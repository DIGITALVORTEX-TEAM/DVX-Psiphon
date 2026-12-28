# DVX Psiphon

**Digital Vortex** · A self-hosted dashboard and terminal manager for the Psiphon Console Client. Independent software, unaffiliated with Psiphon Inc.

The one-line installer follows the latest stable [GitHub Release](https://github.com/DIGITALVORTEX-TEAM/DVX-Psiphon/releases). Development builds on main can differ from the latest stable package.

## Install or migrate

Use Ubuntu 22.04, Ubuntu 24.04 or Debian 12 with systemd. Review [install.sh](install.sh) before running as root. The installer uses the latest release and verifies its checksum. Linux AMD64 downloads a pinned official Core. On Linux ARM64 the archive includes a DVX build of the standalone [Psiphon Console Client](https://github.com/Psiphon-Labs/psiphon-tunnel-core/tree/515c9365b86dda204e0759e870f2ba6690e043f4), built from pinned upstream sources. No environment variables or compiler are required. The optional CORE_URL and CORE_SHA256 override must be supplied together.

The bundled ARM64 Core is distributed separately from the MIT manager under its upstream GPL license (CORE-LICENSE). The release includes the corresponding source archive with vendored dependencies, psiphon-core-source.tar.gz. Use [the build script](deploy/build-arm-core.sh) with Go 1.27 to reproduce the standalone client. DVX builds are not official Psiphon binaries.

    sudo bash -c 'bash <(curl -fsSL https://raw.githubusercontent.com/DIGITALVORTEX-TEAM/DVX-Psiphon/main/install.sh)'

New installations listen on 127.0.0.1:8443. Save the initial password. Run the SSH command printed by the installer on your own computer, then open http://127.0.0.1:8443. Import an authorized Psiphon JSON configuration. Start a region and wait for an HTTPS exit check. Traffic counters include checks.

Run the new installer once to migrate from DIGITALVORTEX-TEAM/psiphon-manager. Make a separate private backup first. Plan a short outage. DVX reuses the service names, service user, settings and database paths. Accounts, ports, region data and enabled flags survive migration. Browser sessions and temporary Berlin searches end. If panel startup fails, installation restores the previous files and restarts the previous active panel. Legacy public HTTP settings remain unencrypted until changed.

## Terminal

Run **sudo dvx-psiphon** for the menu. Use **sudo dvx-psiphon help** for direct commands.

| Task | Command after sudo dvx-psiphon |
| --- | --- |
| Health and logs | status, doctor, logs --once, repair |
| Services | start, stop, restart |
| Access | address, port 8444, local, domain panel.example.org, public-ip |
| Account | reset-password |
| Regions | discover, regions, tunnel start DE, tunnel test DE, tunnel stop DE, tunnel port DE 21999 |
| Temporary exit | berlin start, berlin status, berlin stop |
| Xray | export |
| Maintenance | backup, restore /private/archive.tar.gz, update, uninstall |

Domain mode uses a local Let's Encrypt lineage or offers standalone Certbot issuance on TCP 80. Restrict panel access with your own firewall. Verify a self-signed public IP certificate fingerprint over SSH. Public HTTP is for isolated trusted networks only.

Backups stop managed services temporarily and save state to a private archive in the current directory. Separately save /etc/psiphon-manager. Only restore trusted archives. Uninstall requires typing UNINSTALL and deletes all dedicated panel files, credentials, data and settings. External backups and shared Certbot certificates are outside the installation.

## Dashboard

Switch between cards and table without losing selection. Search by country or estimated city. Bulk controls target matching rows. Xray exports include verified countries only. SOCKS5 is local and unauthenticated. Berlin search tries ten independent DE connections and requires two matching IP and city checks before showing the temporary port. Availability is not guaranteed. A failed recheck closes it.

## Development

Use Node 24, Go 1.27 and Chrome. Run npm ci, npm run build, go test ./..., go build -o manager . and npx playwright test. Package with bash deploy/package.sh. Run lifecycle tests only in disposable CI machines. For local live tests set PM_TEST_CONFIG and PM_TEST_CORE to absolute paths outside the checkout. Never commit private credentials, configs or state.

[API](openapi.json) · [Security](SECURITY.md) · [MIT](LICENSE) · [Core license](https://github.com/Psiphon-Labs/psiphon-tunnel-core-binaries/blob/master/LICENSE)
