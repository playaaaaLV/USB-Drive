# USB Drive Installer for Windows

Portable Windows x64 installer for USB Drive. Extract the complete ZIP and run
**USB Drive Installer.exe**. Tizen Studio and a separate .NET installation are not required.

Enable Developer Mode on the TV, set its Host PC IP to this computer's LAN IP,
and restart the TV. Enter the TV's IP address in the installer and press Install USB Drive.
The **Host PC IP** in Developer Mode is the computer's address. Find the **TV IP address** under Settings > General > Network > Network Status > IP Settings.

It reads the model and DUID, creates/reuses a local certificate, signs the
unsigned bundled WGT, uploads it and launches the app.

Automatic mode creates or reuses a Samsung profile for the target TV. If no Samsung profile exists, it opens Samsung Account sign-in in the browser and requests a DUID-bound Samsung certificate. Legacy Tizen profiles are used only when **Existing Tizen** is selected explicitly. A new installation on a new PC therefore needs internet and a Samsung account. No Tizen SDK signing keys or SDK distributor P12 files are bundled. Existing Tizen profiles can still be used offline; signature validation is never disabled.

The modified backend was tested on Samsung Q80T / Tizen 5.5: DUID reading, signing, installation, launch and update with the saved profile. Fresh Samsung online provisioning and other TV models remain unverified here. No Studio installation is required.

An app installed under another author certificate may need replacement. The GUI
asks first (No selected by default). Replacement clears the app's thumbnail
cache, not files on the USB drive. Later updates reuse the saved author certificate.

Private signing material is stored only in `%LOCALAPPDATA%\USB Drive Installer`.
Keep that folder for updates and do not publish it. Logs and failure details are
available through Help. No personal signing keys are shipped in this download.

## Build

Requires .NET 10 SDK on the build computer only. Run `build.ps1` from PowerShell.
It verifies and builds the included modified Apps2Samsung CLI source archive, builds the self-contained Windows executable and generates an unsigned WGT from `src`, embeds its checksum in the installer, and stages the licenses and source archive. NuGet restore requires internet on the build computer.
The UI is GPL-3.0-or-later. The modified Apps2Samsung 3.3.1 CLI is GPL-3.0-only; its complete corresponding source, change description and upstream notices are under licenses. USB Drive remains GPL-2.0-or-later. Samsung's three public CA files are Apache-2.0; provenance and exact hashes are documented in LICENSE-AUDIT.md and Samsung-CA-NOTICE.txt.

Backend: https://github.com/Apps2Samsung/Apps2Samsung/tree/v3.3.1
No Samsung SDK executables are required: the backend implements SDB in-process.

CLI diagnostics (same check/install pipeline as the GUI):

```
"USB Drive Installer.exe" --check --tv 192.168.1.50
"USB Drive Installer.exe" --install --tv 192.168.1.50
```

Result: `%LOCALAPPDATA%\USB Drive Installer\last-result.json`.
`--allow-remove` explicitly allows replacing an existing app; omit it for updates.

The distributed payload has no author/distributor signature or TV DUID. Signing happens only on the installation computer.
