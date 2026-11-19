# Distribution license audit — 2026-11-20

Scope: the USB Drive 1.0.0 WGT, Windows installer, modified CLI and corresponding source archives. This records concrete provenance and packaging checks, not a guarantee about every jurisdiction or codec patent.

## Samsung and Tizen files

The original Apps2Samsung v3.3.1 CLI embedded seven Tizen SDK signing files. A separate redistribution grant for those exact SDK private-key/P12 assets was not established from the official certificate-generator 0.1.4 package or the Tizen Studio open-source license information. The distributed CLI has therefore been rebuilt without those resources. They are also absent from its accompanying source archive. No copy of the original CLI binary or its unfiltered source archive is shipped.

The remaining three Samsung public CA certificates are byte-identical to the files published by Samsung under Apache-2.0 at:
https://github.com/Samsung/tizen-agent-skills/tree/0ca2666e054e0b1c5a31631b359a574f1c22c2c7/tizen-sdk-skills/common/assets/samsung-tv-ca
The official LICENSE and NOTICE are included. These are public certificates, not private keys. This provenance is independent of the GPL license of Apps2Samsung.

## Included licenses and source

- USB Drive: GPL-2.0-or-later, application source and build scripts in this repository.
- FFmpeg preview core: LGPL-2.1-or-later; CONFIG_GPL=0, CONFIG_NONFREE=0, CONFIG_VERSION3=0. Exact FFmpeg, bindings and Emscripten source archives, configuration and rebuild instructions in third_party/ffmpeg. FFmpeg.wasm bindings: MIT.
- Windows installer: GPL-3.0-or-later, C# source and build.ps1.
- Apps2Samsung CLI/Core: GPL-3.0-only, modified corresponding source archive with USB-DRIVE-CHANGES.md. Backend is built from this archive, not downloaded as the original binary.
- .NET runtime: MIT and bundled third-party notices.
- TizenSdb.Core 1.1.9: MIT; package repository commit 1c7515f727f5ec0c3a8c7aa9435ed625418a92b5, https://github.com/PatrickSt1991/tizen-sdb. Upstream LICENSE.txt is retained verbatim, including its placeholder copyright line; actual author attribution appears in Apps2Samsung-NOTICE.md.
- Spectre.Console and Spectre.Console.Ansi 0.57.2: MIT, repository commit bbbb5729dde27b58deee44f447a788eea46ee451, https://github.com/spectreconsole/spectre.console.
- Portable.BouncyCastle 1.9.0: Bouncy Castle license (MIT-style), https://github.com/bcgit/bc-csharp/blob/release-1.9.0/crypto/License.html.
- Microsoft cryptography dependencies: MIT; the package licenses and third-party notices are included.

## Verified

The modified Core assembly has no TizenSdk embedded resources. The CLI embeds exactly the three verified Samsung public CAs. An attempt to create a new SDK profile is rejected without writing signing files. Installation/update using the owner's existing local profile succeeded on Q80T; no removal of the TV app was needed.

New-PC setup now uses the existing upstream Samsung online provisioning flow. That flow requires the user's account and has not been end-to-end tested in this audit. The TV application itself remains offline and unchanged.

## Distribution packaging — 2026-11-30

The Windows installer payload is generated unsigned from `src`. Personal author/distributor signatures and device-bound certificates are not distributed. The standalone device-signed WGT has been removed from the release and repository. The installer signs the payload locally using the installing user's profile.
