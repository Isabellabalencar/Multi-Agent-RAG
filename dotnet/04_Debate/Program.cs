using OpenAI.Chat;
using OpenAI.Embeddings;

string key = Environment.GetEnvironmentVariable("OPENAI_API_KEY")
    ?? throw new Exception("Configure OPENAI_API_KEY.");
var chat = new ChatClient("gpt-4o-mini", key);
var embeddings = new EmbeddingClient("text-embedding-3-small", key);

var financial = new KnowledgeBase(embeddings);
var legal = new KnowledgeBase(embeddings);
var strategic = new KnowledgeBase(embeddings);
await financial.LoadAsync("financial.txt");
await legal.LoadAsync("legal.txt");
await strategic.LoadAsync("strategic.txt");

var agents = new List<RagAgent>
{
    new("Financial Agent", "Avalia custos e receitas.",
        financial, chat),
    new("Legal Agent", "Avalia requisitos e riscos jurídicos.",
        legal, chat),
    new("Strategic Agent", "Avalia oportunidades e estratégia.",
        strategic, chat)
};

var technology = new KnowledgeBase(embeddings);
await technology.LoadAsync("technology.txt");
agents.Add(new RagAgent("Technology Agent",
    "Avalia infraestrutura, alojamento e segurança.",
    technology, chat));

Console.WriteLine("Introduz a pergunta:");
string question = Console.ReadLine() ?? "Devemos lançar o produto?";
if (string.IsNullOrWhiteSpace(question))
    question = "Devemos lançar o produto?";

var legalAgent = agents.First(a => a.Name == "Legal Agent");
var financialAgent = agents.First(a => a.Name == "Financial Agent");

AgentResult[] independent = await Task.WhenAll(
    agents.Where(a => a.Name != "Financial Agent")
          .Select(a => a.AnalyzeAsync(question)));

AgentResult legalResult = independent.First(
    r => r.Agent == legalAgent.Name);

AgentResult financialResult = await financialAgent.AnalyzeAsync(
    question, FormatResults(new[] { legalResult }));

AgentResult[] results = independent.Append(financialResult).ToArray();
foreach (var result in results)
    Console.WriteLine($"\n{result.Agent}:\n{result.Analysis}");

var proposer = agents.First(a => a.Name == "Strategic Agent");
AgentResult proposal = results.First(r => r.Agent == proposer.Name);
string debateEvidence = FormatResults(results);

for (int round = 0; round < 3; round++)
{
    string criticism = await ReviewAsync(chat, question,
        debateEvidence, proposal.Analysis);

    proposal = await proposer.AnalyzeAsync(question,
        $"Proposta anterior:\n{proposal.Analysis}\n" +
        $"Revisão crítica:\n{criticism}\n" + debateEvidence);

    Console.WriteLine($"\nRonda {round + 1}:\n{proposal.Analysis}");
}
results = results.Select(r => r.Agent == proposer.Name
    ? proposal : r).ToArray();

string evidence = FormatResults(results);
string recommendation = await ReviewAsync(
    chat, question, evidence, evidence);
Console.WriteLine("\n=== RECOMENDAÇÃO FINAL ===");
Console.WriteLine(recommendation);

static string FormatResults(IEnumerable<AgentResult> results)
{
    return string.Join("\n\n", results.Select(r =>
        $"{r.Agent}\nAnálise: {r.Analysis}\n" +
        $"Fontes recuperadas:\n{r.Evidence}"));
}

static async Task<string> ReviewAsync(ChatClient chat,
    string question, string evidence, string proposal)
{
    var response = await chat.CompleteChatAsync(
        new List<ChatMessage>
        {
            new SystemChatMessage("És um agente crítico. " +
                "Compara a proposta com as fontes originais. " +
                "Identifica contradições, riscos e lacunas. " +
                "Apresenta recomendação condicionada, quando necessário. " +
                "Cita apenas fontes fornecidas; não inventes factos."),
            new UserChatMessage($"Pergunta: {question}\n" +
                $"Evidências:\n{evidence}\nProposta:\n{proposal}")
        });
    return response.Value.Content[0].Text;
}
