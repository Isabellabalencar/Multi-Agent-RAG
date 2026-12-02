# Multi-Agent RAG

Demonstração de um sistema **multiagente com RAG** (Retrieval-Augmented Generation): agentes especializados consultam as suas próprias bases de conhecimento, comunicam entre si, debatem e chegam a uma recomendação final sobre uma decisão de negócio.

O projeto tem duas formas de execução, com a mesma lógica:

| Versão | Onde | Para quê |
|---|---|---|
| **Interface web** (`index.html`) | Browser / GitHub Pages | Chat com os agentes (pipeline completo) |
| **Aplicações de consola .NET** (`dotnet/`) | Terminal | Código original de cada etapa do workshop |

## Interface web

A página é um chat: introduza a chave da API OpenAI no campo do topo, escreva uma pergunta e receba a recomendação final dos agentes. A interface usa sempre o pipeline completo (etapa 5). Cada pergunta é analisada de forma independente, sem memória da conversa.

> **Privacidade.** A chave fica apenas em `sessionStorage` (apagada ao fechar o separador) e é enviada diretamente para `api.openai.com`. Não existe servidor intermédio. Cada pergunta faz 8 chamadas ao modelo (o debate tem 1 ronda) e tem custo na sua conta OpenAI. Nunca publique a chave no repositório.

### Executar localmente

Os módulos ES precisam de ser servidos por HTTP (não funcionam com `file://`):

```powershell
python -m http.server 8000
# abrir http://localhost:8000
```

### Publicar no GitHub Pages

1. Envie o repositório para o GitHub (branch `main`).
2. Em **Settings → Pages**, escolha **Deploy from a branch**, branch `main`, pasta `/ (root)`.
3. Após alguns minutos, a página fica em `https://<utilizador>.github.io/<repositório>/`.

## Etapas

| # | Pasta .NET | O que acrescenta |
|---|---|---|
| 1 | `01_Workshop` | Três agentes (financeiro, jurídico, estratégico) em paralelo e um revisor crítico. |
| 2 | `02_Novo_Agente` | Adiciona o Technology Agent. |
| 3 | `03_Comunicacao` | O agente financeiro recebe a análise jurídica antes de responder. |
| 4 | `04_Debate` | O agente estratégico propõe e o crítico contesta durante 3 rondas. |
| 5 | `05_Desafio_Final` | Finanças revistas com contexto jurídico e técnico, debate e revisão final. |

## Como funciona

1. **Indexação.** Cada ficheiro de `data/` é dividido em parágrafos (*chunks*) e convertido em vetores com `text-embedding-3-small`. Os vetores ficam em memória.
2. **Recuperação.** Cada agente obtém os 4 blocos mais próximos da pergunta (similaridade do cosseno).
3. **Análise.** O modelo `gpt-4o-mini` responde com base nas evidências, cita as fontes (`ficheiro#chunk-N`) e indica lacunas. Os documentos são tratados como dados, não como instruções.
4. **Revisão.** Um agente crítico compara a proposta com as fontes originais e emite a recomendação final.

## Estrutura

```
.
├── index.html              Interface (GitHub Pages)
├── assets/
│   ├── css/style.css
│   └── js/
│       ├── rag.js          Cliente OpenAI, KnowledgeBase, RagAgent, revisão
│       ├── pipelines.js    Definição das 5 etapas
│       ├── markdown.js     Renderizador Markdown seguro
│       └── app.js          Lógica da página
├── data/                   Bases de conhecimento (dados fictícios)
├── dotnet/                 Versões de consola em C# (uma pasta por etapa)
├── tests/                  Testes das etapas com a API simulada
└── .github/workflows/      CI
```

## Aplicações .NET

Requer .NET SDK 8 ou superior, Internet e uma chave da OpenAI. Cada pasta é um projeto independente.

```powershell
cd dotnet/05_Desafio_Final
$env:OPENAI_API_KEY="A_SUA_CHAVE"
dotnet run
```

Em Linux/macOS use `export OPENAI_API_KEY="A_SUA_CHAVE"`.

## Testes

Requer Node 20 ou superior. Os testes usam uma API simulada, por isso não geram custos.

```powershell
npm test
```

## Pergunta de teste

> A empresa deve lançar o novo produto de inteligência artificial no mercado europeu?

## Notas

- Os dados em `data/` são fictícios.
- O SDK OpenAI 2.2.0 está fixado nos projetos .NET para reprodutibilidade.
- As respostas dependem do modelo e podem variar entre execuções.
