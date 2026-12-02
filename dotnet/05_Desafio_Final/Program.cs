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

var financeAgent = agents.First(a => a.Name == "Financial Agent");
var strategyAgent = agents.First(a => a.Name == "Strategic Agent");

AgentResult[] initial = await Task.WhenAll(
    agents.Select(a => a.AnalyzeAsync(question)));

string dependencies = FormatResults(initial.Where(r =>
    r.Agent == "Legal Agent" || r.Agent == "Technology Agent"));

AgentResult revisedFinance = await financeAgent.AnalyzeAsync(
    question, dependencies);

AgentResult[] results = initial.Select(r =>
    r.Agent == financeAgent.Name ? revisedFinance : r).ToArray();

foreach (var r in results)
    Console.WriteLine($"\n{r.Agent}:\n{r.Analysis}");

string evidence = FormatResults(results);
AgentResult proposal = results.First(r =>
    r.Agent == strategyAgent.Name);

for (int round = 0; round < 3; round++)
{
    string review = await ReviewAsync(chat, question,
        evidence, proposal.Analysis);
    proposal = await strategyAgent.AnalyzeAsync(question,
        $"Proposta anterior: {proposal.Analysis}\n" +
        $"Objeções: {review}\n{evidence}");
    Console.WriteLine($"Ronda {round + 1} concluída.");
}

string final = await ReviewAsync(chat, question,
    evidence, proposal.Analysis);
Console.WriteLine("\n=== RECOMENDAÇÃO FINAL ===");
Console.WriteLine(final);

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
