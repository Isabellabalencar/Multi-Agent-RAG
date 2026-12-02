using OpenAI.Embeddings;

public record Document(string Source, string Content,
                       float[] Vector);

public class KnowledgeBase
{
    private readonly EmbeddingClient _client;
    private readonly List<Document> _documents = new();

    public KnowledgeBase(EmbeddingClient client)
    {
        _client = client;
    }

    public async Task<float[]> EmbedAsync(string text)
    {
        var result = await _client.GenerateEmbeddingAsync(text);
        return result.Value.ToFloats().ToArray();
    }

    public async Task LoadAsync(string path)
    {
        string text = await File.ReadAllTextAsync(path);
        string[] chunks = text.Split(
            new[] { "\r\n\r\n", "\n\n" },
            StringSplitOptions.RemoveEmptyEntries);

        for (int i = 0; i < chunks.Length; i++)
        {
            string chunk = chunks[i].Trim();
            if (string.IsNullOrWhiteSpace(chunk)) continue;
            float[] vector = await EmbedAsync(chunk);
            _documents.Add(new Document(
                $"{path}#chunk-{i + 1}", chunk, vector));
        }
    }
    public async Task<string> SearchAsync(
        string question, int topK = 3)
    {
        float[] query = await EmbedAsync(question);
        var matches = _documents
            .OrderByDescending(d => Similarity(query, d.Vector))
            .Take(topK);
        return string.Join("\n\n", matches.Select(d =>
            $"[{d.Source}]\n{d.Content}"));
    }

    private static double Similarity(float[] a, float[] b)
    {
        if (a.Length != b.Length)
            throw new ArgumentException("Dimensões diferentes.");
        double dot = 0, normA = 0, normB = 0;
        for (int i = 0; i < a.Length; i++)
        {
            dot += (double)a[i] * b[i];
            normA += (double)a[i] * a[i];
            normB += (double)b[i] * b[i];
        }
        double denominator = Math.Sqrt(normA) * Math.Sqrt(normB);
        return denominator == 0 ? 0 : dot / denominator;
    }
}
