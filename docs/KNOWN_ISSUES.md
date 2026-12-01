# Problemas conhecidos e limitações

1. **Integrações nunca testadas contra os serviços reais.** Chat, assistente, imagens, voz, transcrição e Zernio usam os SDKs/endpoints oficiais, mas neste ambiente não havia chaves. O primeiro uso real pode revelar ajustes (nomes de modelo, limites, formatos). Os testes automáticos usam provedores falsos registrados só em teste.
2. **Instalador sem assinatura de código.** O SmartScreen avisa "editor desconhecido". Resolver exige um certificado (custo) — decisão do usuário.
3. **Instalador da versão 0.1.0 gerado no Linux.** O electron-builder precisa do Wine para gerar o desinstalador, e o Wine falha neste ambiente (`free(): invalid pointer`). O `HISTORIEI-Setup.exe` desta entrega foi compilado com o makensis nativo (`scripts/build-installer-linux.sh`): instala por usuário em `%LOCALAPPDATA%\Programs\HISTORIEI`, cria atalhos e desinstalador, e preserva os dados. As próximas versões saem do GitHub Actions (Windows) com o instalador padrão do electron-builder, que é o que a atualização automática usa. Antes de instalar a primeira versão oficial, desinstale esta (os dados em `%APPDATA%\HISTORIEI` continuam).
4. **FFmpeg não vem embutido.** Para incluir, coloque `ffmpeg.exe` e `ffprobe.exe` em `resources/ffmpeg` antes do build (ver `resources/ffmpeg/README.md` e a licença do FFmpeg). Sem isso o app usa o FFmpeg do PATH ou o caminho configurado.
5. **Prévia do editor é aproximada.** A prévia usa CSS para efeitos de câmera e legendas; o resultado final é o render do FFmpeg.
6. **Repositório público.** O código está em https://github.com/JulianoBoaventura/historiei (público, por decisão do usuário em 01/12/2026). As releases ficam visíveis para qualquer pessoa e o electron-updater lê sem token. Se o repositório voltar a ser privado, a atualização automática dos usuários para de funcionar (ver docs/BUILD_E_RELEASE.md).
7. **Idiomas.** Só pt-BR traduzido.
8. **Preços de API.** A tabela de custos vem vazia de propósito: os valores mudam e dependem do plano; informe-os em Configurações → Custos para que as estimativas apareçam.
9. **Mensagens de validação.** Alguns erros de validação de entrada (zod) ainda aparecem em inglês.
10. **Seletor de mídia.** Ao atingir o máximo de itens, o seletor não explica por que não aceita mais.
11. **Narração longa numa chamada só.** A geração de voz envia o texto inteiro em uma requisição. Os provedores limitam o tamanho (OpenAI TTS: 4.096 caracteres, ~4 min de fala; ElevenLabs multilingual v2: 10.000, ~10 min). Para vídeos de 15–30 min, gere a narração por cena ou por parte até o app dividir o texto sozinho.
12. **Render: números de referência** em docs/DESEMPENHO_RENDER.md. Sem GPU compatível, a opção "Rápido" da CPU corta ~40% do tempo com perda pequena de qualidade.
