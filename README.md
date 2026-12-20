<p align="center">
  <img src="assets/icon.png" width="96" alt="grab icon">
</p>

<h1 align="center">grab</h1>

<p align="center">
  <a href="https://github.com/milliondollarmansion/grab/stargazers"><img src="https://img.shields.io/github/stars/milliondollarmansion/grab?style=for-the-badge&color=0078d4" alt="stars"></a>
  <img src="https://komarev.com/ghpvc/?username=milliondollarmansion&label=visitors&color=0078d4&style=for-the-badge" alt="visitors">
</p>

grab saves videos and music from links. It has a small Windows 11 window app and a command line tool. You paste a link, pick video or audio, pick a format, and it downloads.

It works with YouTube, SoundCloud, Twitter/X, Facebook, Instagram, TikTok, Vimeo, Twitch, Reddit, and other sites that yt-dlp supports.

## What it does

- Saves video as mp4, mkv, mov, webm or avi.
- Saves audio as mp3, wav, flac, m4a, opus, aac or ogg.
- Lets you pick a quality, from best down to 360p, or a smaller audio size.
- Takes one link or many links at once.
- Keeps a download history.
- Shows info about a link, searches YouTube, and shows song lyrics.
- Installs yt-dlp and ffmpeg for you. You do not need to download them by hand.
- Saves files to your Downloads folder by default. You can change the folder in Settings.

## The window app

The app is built with Electron and uses the Windows 11 look: Mica background, dark theme, and one font.

- First run: install yt-dlp and ffmpeg from the Home menu if they are missing.
- Then pick "Install a video or audio", paste a link, and choose the format and quality.
- The download runs in its own command window, so you can see the progress and speed there.
- Settings has the default save folder and an "always ask for a folder" switch.

On Windows, the desktop shortcut and Start menu entry come from the MSI installer. The portable build is a folder with `grab.exe` inside.

## The command line

```sh
# download a video (asks video/audio, format and quality when run in a terminal)
grab "https://youtu.be/VIDEO_ID"

# audio only, as mp3
grab -a --aformat mp3 "https://youtu.be/VIDEO_ID"

# video up to 720p, with English subtitles
grab -q 720 --subs "https://youtu.be/VIDEO_ID"

# save into a folder you pick
grab -o ./music "https://youtu.be/VIDEO_ID"

# info, search, lyrics, history, tool check
grab info "https://youtu.be/VIDEO_ID"
grab search "lofi hip hop" -n 5
grab search "lofi hip hop" --get 2 -a
grab lyrics "Daft Punk - Harder Better Faster Stronger"
grab history
grab check

# install yt-dlp and ffmpeg (or only one)
grab setup
grab setup ffmpeg
```

Run `grab --help` for all options. Run `grab` with no arguments in a terminal to open the menu.

## Requirements

- Node.js 18 or newer.
- Windows 10 or 11 for the app. The CLI also runs on macOS and Linux, but the app is built for Windows.

ffmpeg is needed to convert audio and to merge video with sound. Without it, grab saves the best ready-made file it can get (m4a for audio).

## Build and run

```sh
npm install

# run the app from source
npm run app

# run the CLI from source
npm start -- "https://youtu.be/VIDEO_ID"

# portable Windows folder: dist/grab-win32-x64/grab.exe
npm run build:app

# MSI installer: dist-msi/grab 1.0.0.msi
npm run build:msi
```

The MSI is not signed with a certificate, so Windows SmartScreen may warn you the first time.

## Where files go

- Tools that grab installs: `~/.grab/bin` (yt-dlp, ffmpeg, ffprobe).
- Settings: `~/.grab/settings.json`.
- History: `~/.grab/history.json`.
- Downloads: your Windows Downloads folder, or the folder you set in Settings.

## Star history

<a href="https://star-history.com/#milliondollarmansion/grab&Date">
  <img src="https://api.star-history.com/svg?repos=milliondollarmansion/grab&type=Date" alt="Star history chart" width="600">
</a>

## Repo stats

<p>
  <img src="https://github-readme-stats.vercel.app/api/pin/?username=milliondollarmansion&repo=grab&theme=dark" alt="grab repo stats">
</p>

## License

MIT
