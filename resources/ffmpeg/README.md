# FFmpeg empacotado (opcional)

Coloque aqui `ffmpeg.exe` e `ffprobe.exe` (builds oficiais para Windows, por exemplo de https://ffmpeg.org/download.html)
antes de gerar o instalador para que o HISTORIEI já venha com o FFmpeg.

Os binários **não** são versionados no Git (ver `.gitignore`). Respeite a licença do build escolhido (LGPL/GPL) e
inclua o arquivo de licença correspondente nesta pasta.

Sem estes arquivos, o HISTORIEI procura o FFmpeg em: caminho configurado em Configurações → Mídia, e depois no PATH do Windows.

## yt-dlp (opcional)

Para baixar vídeos de referência por link (Instagram, TikTok, YouTube…), coloque também o `yt-dlp.exe`
(https://github.com/yt-dlp/yt-dlp/releases, licença Unlicense) nesta pasta. Sem ele, o HISTORIEI procura o caminho
configurado na tela Vídeos de referência → Configurar yt-dlp e depois o PATH. Links diretos .mp4 e arquivos locais não precisam dele.
