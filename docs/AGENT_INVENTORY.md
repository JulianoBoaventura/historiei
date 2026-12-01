# Inventário de agentes, skills, comandos e hooks

Levantamento do que **realmente existia** no ambiente de desenvolvimento (sessão em nuvem do Claude Code, 30/11–01/12/2026).

## Everything Claude Code (ECC)
**Não instalado neste ambiente.** Não havia `~/.claude/agents`, nem `.claude/` no projeto, nem os comandos/hooks do ECC. Nenhum agente do ECC foi usado, e esta documentação não afirma o contrário. Para usar o ECC numa próxima sessão, instale-o conforme o repositório de referência e atualize este inventário.

## O que havia
| Recurso | Tipo | Uso neste projeto |
|---|---|---|
| Claude Code (sessão única) | agente principal | Arquitetura, implementação, testes, empacotamento e documentação |
| Subagentes genéricos (Explore, Plan, general-purpose) | agentes | Não usados: a regra da plataforma é só usar subagentes quando o usuário pede |
| Skills disponíveis (claude-api, code-review, security-review, simplify, run etc.) | skills | `claude-api` consultada para os modelos e a API da Anthropic |
| Hooks | hooks | Nenhum hook do projeto |

## Como as responsabilidades foram cobertas
Sem agentes especializados, a revisão cruzada foi substituída por verificação automática independente do autor: lint sem avisos, typecheck estrito, 34 testes unitários, teste ponta a ponta no Electron real com render FFmpeg conferido por ffprobe, e varredura de segredos. Ver docs/AGENT_REPORTS.md.
