# Inventário de agentes, skills, comandos e hooks

Levantamento do que **realmente existia** no ambiente de desenvolvimento (sessão em nuvem do Claude Code, 30/11–01/12/2026).

## Everything Claude Code (ECC)
**Sessão 30/11–01/12 (v0.1.0):** não instalado; nenhum agente do ECC foi usado nessa etapa.

**Sessão de usabilidade (01/12/2026, a pedido do usuário):** o ECC foi clonado do repositório oficial dentro da sessão em nuvem (fora do projeto; nada dele vai para o Git). Usados de fato:

| Recurso do ECC | Tipo | Para quê |
|---|---|---|
| `react-reviewer` | agente | Estado, efeitos, corridas de carregamento, autosave, seletores do Zustand |
| `a11y-architect` | agente | Teclado, foco em diálogos, rótulos, abas, listas clicáveis |
| `silent-failure-hunter` | agente | Erros engolidos (`catch` vazio, falhas sem aviso) |
| `typescript-reviewer` | agente | Tipos, validação de entrada, consultas SQL (LIKE sem escape) |
| `e2e-testing`, `windows-desktop-e2e`, `verification-loop` | skills | Desenho dos testes de layout e comportamento com Playwright no Electron |

Como o ECC não fica instalado no projeto, uma próxima sessão precisa cloná-lo de novo para usá-lo.

## O que havia
| Recurso | Tipo | Uso neste projeto |
|---|---|---|
| Claude Code (sessão única) | agente principal | Arquitetura, implementação, testes, empacotamento e documentação |
| Subagentes genéricos (Explore, Plan, general-purpose) | agentes | Não usados: a regra da plataforma é só usar subagentes quando o usuário pede |
| Skills disponíveis (claude-api, code-review, security-review, simplify, run etc.) | skills | `claude-api` consultada para os modelos e a API da Anthropic |
| Hooks | hooks | Nenhum hook do projeto |

## Como as responsabilidades foram cobertas
Sem agentes especializados, a revisão cruzada foi substituída por verificação automática independente do autor: lint sem avisos, typecheck estrito, 34 testes unitários, teste ponta a ponta no Electron real com render FFmpeg conferido por ffprobe, e varredura de segredos. Ver docs/AGENT_REPORTS.md.
