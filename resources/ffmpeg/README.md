# FFmpeg empacotado (opcional)

Coloque aqui `ffmpeg.exe` e `ffprobe.exe` (builds oficiais para Windows, por exemplo de https://ffmpeg.org/download.html)
antes de gerar o instalador para que o HISTORIEI já venha com o FFmpeg.

Os binários **não** são versionados no Git (ver `.gitignore`). Respeite a licença do build escolhido (LGPL/GPL) e
inclua o arquivo de licença correspondente nesta pasta.

Sem estes arquivos, o HISTORIEI procura o FFmpeg em: caminho configurado em Configurações → Mídia, e depois no PATH do Windows.
