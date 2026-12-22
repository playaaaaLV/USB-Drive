# USB Drive

An offline USB media browser for Samsung Tizen TVs, operated with the TV remote.
Current release: **1.0.0**. Written in JavaScript, HTML and CSS.

## Screenshots

![Folders and media on the USB drive](docs/screenshots/browser.png)

| Hold OK on a file | Built-in player |
|---|---|
| ![Move and Delete menu](docs/screenshots/file-menu.png) | ![Built-in video player](docs/screenshots/player.png) |

![Windows installer](docs/screenshots/installer.png)

The files, TV model, DUID and IP address are sample data. The app screens were captured in a desktop browser.

## Features

- Opens the first connected USB drive and reports when none is available.
- Folder navigation and a large media grid; hides common system folders.
- Filters common video, audio and photo extensions. Actual playback support depends on the TV's codecs and file format support.
- Video thumbnails sampled beyond the opening frame, with dark-frame rejection and a persistent IndexedDB cache (up to 1,500 frames).
- Requests the Samsung USB video player, with an integrated AVPlay fallback. Photos and audio use the app's viewer/player.
- Hold OK on a file for **Move** or **Delete**. Delete requires confirmation, with **No** selected initially. Back cancels; deletion is permanent.
- Runs on the TV without a PC, IP Remote or internet after installation.

## Compatibility

**Tested:** Samsung QE65Q80TATXXH (Q80T, 2020), Tizen 5.5, Chromium 69.
Other Samsung Tizen TVs are **unverified**, including newer models. This is not an Android TV, LG webOS or pre-Tizen Samsung app.

The app depends on Tizen filesystem read/write APIs, removable-storage access,
Web Workers, SharedArrayBuffer and WebAssembly. The Samsung native video-player
application ID is firmware-specific. The manifest's required_version=3.0 is a
packaging declaration, not a claim that every Tizen 3.0 TV is supported.
Writable storage is required for Move/Delete. The app targets one USB drive;
when several are present it uses the first enumerated drive.

## Windows installer

The portable Windows x64 installer reads the DUID, creates/reuses a signing profile,
signs and installs USB Drive without Tizen Studio. Automatic mode uses Samsung certificates and requires Samsung Account sign-in and internet for a new profile. A legacy Tizen profile is used only when explicitly selected. See [installer/README.md](installer/README.md).

## Install using Tizen Studio

You need a computer for sideloading, but not for everyday use.

1. Install Tizen Studio, Samsung TV Extension and Samsung Certificate Extension.
2. On the TV, open Apps and enter **12345** to open Developer Mode. Enable it,
   enter your computer's LAN IP and restart the TV. Menu details vary by model.
3. Connect the PC and TV to the same network. In Device Manager, add the TV
   using its IP and port **26101**, then connect.
4. Create a Samsung TV certificate profile including your TV's DUID. Use
   **Permit to install applications** in Device Manager if required.
5. Build/sign using your own certificate profile (recommended for another TV):

   ```powershell
   .\scripts\build.ps1 -CertificateProfile "MyTvProfile" -TizenCli "C:\tizen-studio\tools\ide\bin\tizen.bat"
   ```

6. Find the connected target name with `sdb devices`, then install and launch:

   ```text
   tizen install -n "USB Drive.wgt" -t <target-name> -- build/package
   tizen run -p CodexUSB01.Main -t <target-name>
   ```

   Alternatively import `src` as a Tizen Web project and use **Run As > Tizen Web Application**.
7. Open USB Drive from Apps and add it to Home if desired.

The Windows release contains an **unsigned** WGT payload. The installer signs it
locally for the target TV using the user's certificate. No device-specific signed
WGT is distributed. For manual installation, build/sign from `src` using your own
certificate profile as shown above.
Updates must use the same author certificate as the installed app; if switching
authors, remove the old app first (its thumbnail cache will be lost).

Official instructions: [TV device setup](https://developer.samsung.com/smarttv/develop/getting-started/using-sdk/tv-device.html),
[certificates](https://developer.samsung.com/smarttv/develop/getting-started/setting-up-sdk/creating-certificates.html).

## Build and repository layout

- `src/`: clean widget sources and the vendored thumbnail decoder.
- `scripts/build.ps1`: stages only runtime files and signs a WGT with your profile.
- `scripts/package-unsigned.ps1`: creates the unsigned installer payload from `src`.
- `third_party/ffmpeg/`: corresponding sources, hashes and decoder rebuild instructions.

No npm install is needed to package the app. To rebuild the decoder, follow
[PREVIEW-BUILD.txt](third_party/ffmpeg/PREVIEW-BUILD.txt); the app already includes the working binary.
The source archive bundle belongs with public releases, not inside the TV widget.

## License

USB Drive application code is licensed under **GPL-2.0-or-later**, without warranty;
see [LICENSE](LICENSE). Third-party components retain their own licenses.
The current FFmpeg 5.1.3 preview-only core is LGPL-2.1-or-later, optimized with -O3, without nonfree components or external codec libraries.
It is used only for thumbnails, not media playback. The wrapper's MIT metadata
does not change the FFmpeg core's license.

See [third-party notices](src/vendor/NOTICE.txt) and `src/vendor/licenses/`.
Keep `third_party/ffmpeg/` available alongside the app sources and binary when
publishing a release. Samsung player software is not distributed in this project.
This is an independent project, not an official Samsung application.

## Validation

Validated on the Q80T: all 7 cartoon files and all 8 episodes from two test folders generated thumbnails with an empty cache. With an initialized decoder, those folders took approximately 28 and 9.4 seconds respectively. One slow file improved from approximately 39 seconds to 9 seconds using bounded file-range reads. Initial decoder startup can add about 12 seconds. Cached previews survive normal app restarts; other models are unverified.

The queue is preserved when the application is suspended and resumed. File reads use a bounded 16 MiB block cache, with a Tizen filesystem fallback when range reads are unavailable.

Regression checks (Node.js):

```text
node tests/preview-lifecycle.cjs
node tests/preview-ranges.cjs
```
