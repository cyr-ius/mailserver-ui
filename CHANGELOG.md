# Changelog

## [3.4.0](https://github.com/cyr-ius/mailserver-ui/compare/3.3.1...3.4.0) (2026-12-28)


### Features

* **mailboxes:** show the mailbox sizes and optionally their content ([afc2c1c](https://github.com/cyr-ius/mailserver-ui/commit/afc2c1cdde2be17f7452a989067d2c1ad68a9121))
* **ui:** add a close button to the mailbox management panel ([636aba8](https://github.com/cyr-ius/mailserver-ui/commit/636aba854032f74aa87af612676bb5e4ea8473db))
* **ui:** add a cross that clears the search fields ([0467472](https://github.com/cyr-ius/mailserver-ui/commit/04674724ceb2b066cfe19e938ce30b155a637150))


### Bug Fixes

* **deps:** Bump mkdocs-material from 9.8.2 to 9.8.3 ([#170](https://github.com/cyr-ius/mailserver-ui/issues/170)) ([f05b6df](https://github.com/cyr-ius/mailserver-ui/commit/f05b6df366c475d932c6a86fbf36d382cdeb6cf8))
* **deps:** Bump prek from 0.6.1 to 0.6.2 ([#169](https://github.com/cyr-ius/mailserver-ui/issues/169)) ([f211c68](https://github.com/cyr-ius/mailserver-ui/commit/f211c68fc0e4c3a1ba199e834dcdc5e541238445))
* **pending-actions:** detect a mailserver restart made outside the UI ([b2e05e5](https://github.com/cyr-ius/mailserver-ui/commit/b2e05e587a684d207e0e802e812e438760e8d1df))
* **ui:** keep the header dropdowns above sticky table headers ([33ec751](https://github.com/cyr-ius/mailserver-ui/commit/33ec751e099edc0e23a781a059617ec38beabbcb))

## [3.3.1](https://github.com/cyr-ius/mailserver-ui/compare/3.3.0...3.3.1) (2026-12-23)


### Bug Fixes

* **mailserver:** support the DKIM key names and TLS settings of recent docker-mailserver ([d556c53](https://github.com/cyr-ius/mailserver-ui/commit/d556c53ed3b87c6d5aa50a6de335da4773cab00b))

## [3.3.0](https://github.com/cyr-ius/mailserver-ui/compare/3.2.0...3.3.0) (2026-12-23)


### Features

* **mailboxes:** group the list by domain ([ba55192](https://github.com/cyr-ius/mailserver-ui/commit/ba55192f9667f87b56558b7e385b01de04782951))
* **mailboxes:** split the management panel into tabs and compact the password rules ([c6a83a4](https://github.com/cyr-ius/mailserver-ui/commit/c6a83a49847377b745d9d8ba8c03944a4f88a943))
* **web:** use the full screen width ([57de329](https://github.com/cyr-ius/mailserver-ui/commit/57de3294fb63150a86aa217769d35233f9f78434))


### Bug Fixes

* **deps:** Bump prek from 0.6.0 to 0.6.1 ([0958253](https://github.com/cyr-ius/mailserver-ui/commit/09582538a6a71ddf0c0803be4f0455c61129c1b4))
* **deps:** Bump pytest-xdist from 3.8.0 to 3.9.0 ([c0c2da5](https://github.com/cyr-ius/mailserver-ui/commit/c0c2da5852c0a44140bd8054e60160dc065d75f7))
* **deps:** Bump ruff from 0.17.6 to 0.17.7 ([93caa94](https://github.com/cyr-ius/mailserver-ui/commit/93caa94cb2da0ecd0b426ebf83dad6ab7e9c0c2c))
* **deps:** Bump the angular group in /frontend with 9 updates ([3a63120](https://github.com/cyr-ius/mailserver-ui/commit/3a63120a012ab22d7024109c656b01b91f0a9b2c))
* **deps:** Bump astral-sh/uv from 0.13.9 to 0.14.0 ([241419b](https://github.com/cyr-ius/mailserver-ui/commit/241419b2be0885e4d5aba279d3788e2a510faf53))
* **deps:** Bump debugpy from 1.8.22 to 1.8.23 ([80fcc72](https://github.com/cyr-ius/mailserver-ui/commit/80fcc72a5f5a3584ff369837306ec9e82a04d8b4))
* **deps:** Bump mypy from 2.4.1 to 2.5.0 ([6123b99](https://github.com/cyr-ius/mailserver-ui/commit/6123b99400c31839a945223f74938602b08b7234))
* **deps:** Bump python-multipart from 0.0.34 to 0.0.37 ([d1ceaeb](https://github.com/cyr-ius/mailserver-ui/commit/d1ceaeb2212a3aed8a35b3e4c266bc1b8b5d94fe))
* **deps:** Bump ruff from 0.17.7 to 0.17.8 ([b63cb73](https://github.com/cyr-ius/mailserver-ui/commit/b63cb736a8062bf4f40fe697c42ccf4833be688d))
* **deps:** Bump sqlmodel from 0.0.50 to 0.0.51 ([ecd7499](https://github.com/cyr-ius/mailserver-ui/commit/ecd749920d0605774734ea669afc7e05c31bd65b))
* **deps:** Bump the angular group in /frontend with 9 updates ([bd7e5ba](https://github.com/cyr-ius/mailserver-ui/commit/bd7e5bac52d4fb411f782b315b4b6859dc5eed99))
* **devcontainer:** make the data volume writable and persistent ([56e282d](https://github.com/cyr-ius/mailserver-ui/commit/56e282d7c63744cb6443d444c53708ebabd3f89e))
* **dkim:** generate, declare and list the keys of every domain ([a6927e2](https://github.com/cyr-ius/mailserver-ui/commit/a6927e2620a7af6fe7b52d51d7921d84db39e8b5))
* **docker:** pin the base images by digest ([30173d7](https://github.com/cyr-ius/mailserver-ui/commit/30173d709147da5b052cf256a5fd25ab4c516ff2))
* **security:** end sessions on password change and audit every change ([adf63c4](https://github.com/cyr-ius/mailserver-ui/commit/adf63c4d434ce8477f0c549aed7458f60f84a658))
* **web:** reset the forms after an add and make the alias domain optional ([932ba40](https://github.com/cyr-ius/mailserver-ui/commit/932ba40d8bc260ea850c57e339423daa49fae769))

## [3.2.0](https://github.com/cyr-ius/mailserver-ui/compare/3.1.0...3.2.0) (2026-12-07)


### Features

* **ui:** filter the mail log by product and the Fail2ban log by level ([0a65d3e](https://github.com/cyr-ius/mailserver-ui/commit/0a65d3ed1a4d53e726829a4696334d610ada1621))


### Bug Fixes

* **api:** bound every list and free-text parameter ([f031cb9](https://github.com/cyr-ius/mailserver-ui/commit/f031cb940aa8fd906afb67009add9c2711e2ab3f))
* **mailserver:** refuse a multi-line Postfix override value ([4c79720](https://github.com/cyr-ius/mailserver-ui/commit/4c79720a746ac32803cd8291abae72707354d73e))
* **security:** honour X-Forwarded-For only from a trusted proxy ([1e232f9](https://github.com/cyr-ius/mailserver-ui/commit/1e232f905cd936b4fdc022b15ed23fefab4e38f2))
* **security:** never show the DATABASE_URL password ([d9e9b66](https://github.com/cyr-ius/mailserver-ui/commit/d9e9b66d18a2d61cfec0519ad468607e2189b114))
* **ui:** give the Postfix override fields an accessible name ([ba3dcb3](https://github.com/cyr-ius/mailserver-ui/commit/ba3dcb382b08b077c4090c545fbd6e414995dc93))

## [3.1.0](https://github.com/cyr-ius/mailserver-ui/compare/3.0.0...3.1.0) (2026-12-07)


### Features

* **debug:** Add CLI configuration to launch settings ([c5da0b8](https://github.com/cyr-ius/mailserver-ui/commit/c5da0b8e5a752368d2df42c9ac5086ad401497a2))


### Bug Fixes

* **mailboxes:** Keep the open panel and its input when the list refreshes ([90313c4](https://github.com/cyr-ius/mailserver-ui/commit/90313c4de8307e6e18f84dd6d6bad2c1c698f734))
* **mailserver:** Keep the Rspamd response model unbounded ([f7db24d](https://github.com/cyr-ius/mailserver-ui/commit/f7db24dcdb6afa4fa0986f66be87c920406b6747))
* **shell:** Keep a single router outlet across sign-in and sign-out ([b82a08e](https://github.com/cyr-ius/mailserver-ui/commit/b82a08e90041fcbffca00184c4ae0cf0ff1eb8da))

## [3.0.0](https://github.com/cyr-ius/mailserver-ui/compare/2.0.1...3.0.0) (2026-12-06)


### ⚠ BREAKING CHANGES

* a data volume created by an earlier release belongs to root and must be handed over once before upgrading: docker run --rm -v mailserver-ui:/data alpine chown -R 10001:10001 /data
* the API rejects new passwords that do not meet the policy (422); existing passwords keep working.

### Features

* Add an administration CLI and set the first admin password with it ([219d522](https://github.com/cyr-ius/mailserver-ui/commit/219d5226760adbb06c03d6ad8dd32919e732b1d1))
* Manage the database schema with Alembic ([5737708](https://github.com/cyr-ius/mailserver-ui/commit/5737708d6dc77a4681ba452877eb6ea9e85d3b36))
* Require 12-character passwords with four character classes ([0b124c7](https://github.com/cyr-ius/mailserver-ui/commit/0b124c759c7005d148f340c69c16c79189721e8a))
* **ui:** Show a "Backend unavailable" page and reconnect on its own ([bbe39ed](https://github.com/cyr-ius/mailserver-ui/commit/bbe39ed37923bcd262d3bf4617ad33e37e0db8ed))
* **ui:** Sort, search and filter the collection tables ([b7b54ca](https://github.com/cyr-ius/mailserver-ui/commit/b7b54ca7ae504be5f85ebd8daa6262a175867efc))
* Use the standard environment variable names ([eedef3c](https://github.com/cyr-ius/mailserver-ui/commit/eedef3c4abe691c8d641577534141e295477b0a4))


### Bug Fixes

* **api:** Set explicit status codes, lazy log formatting and docstrings ([9625b91](https://github.com/cyr-ius/mailserver-ui/commit/9625b9199d78dc1894199d0eb1daf5f952fa15a0))
* **ci:** Build the documentation on Python 3.15 ([f224c59](https://github.com/cyr-ius/mailserver-ui/commit/f224c59660af69265785848ce8b5a521857dd9a2))
* **ci:** Run the backend checks on Python 3.15 ([fe52f3f](https://github.com/cyr-ius/mailserver-ui/commit/fe52f3f370c35e2571afc46809fc81fe9f1aaf7c))
* **compose:** Reach Docker through an allowlisting socket proxy ([fcdabe7](https://github.com/cyr-ius/mailserver-ui/commit/fcdabe7ba96160f342876dc4ee5e77bcc7a952ff))
* **deps:** Point Dependabot's uv updates to the repository root ([57e8621](https://github.com/cyr-ius/mailserver-ui/commit/57e86218002633b178c7980003d68bb16bd55033))
* **deps:** Replace python-jose with PyJWT ([e2a2d01](https://github.com/cyr-ius/mailserver-ui/commit/e2a2d01e074976c1178ccb7f1b76fc5004ec07ae))
* **devcontainer:** Keep the inner Docker networks off 172.17.0.0/16 ([40c7e62](https://github.com/cyr-ius/mailserver-ui/commit/40c7e622a2846a90f2dfb0085d7c2b39fa5b5b6d))
* **docker:** Install the Docker client without the daemon ([61a3a6f](https://github.com/cyr-ius/mailserver-ui/commit/61a3a6ffb9018b875dd899a6df968fa47cf867f7))
* Keep PATH in the test environment and quote paths in CSRF logs ([ff73d05](https://github.com/cyr-ius/mailserver-ui/commit/ff73d05e14db3a0738c039b14078110e61b9203d))
* Protect state-changing session requests against CSRF ([581df11](https://github.com/cyr-ius/mailserver-ui/commit/581df116e2245b3d8977f6fb0f1a67179a021b01))
* Run the container as an unprivileged user ([ca9646e](https://github.com/cyr-ius/mailserver-ui/commit/ca9646ecc59be14fb7b1101f6e24007e17f3bd2c))
* **security:** Escape usernames in log messages ([e80ae67](https://github.com/cyr-ius/mailserver-ui/commit/e80ae673a71af8d04bb9adb605ffdd2e6ad59284))
* Share the rate limiter counters between workers ([7b0bff0](https://github.com/cyr-ius/mailserver-ui/commit/7b0bff05a8869ba0d5b73485f91941f2635c242a))
* Type secrets as SecretStr and read DATA_DIR through Settings ([97d7316](https://github.com/cyr-ius/mailserver-ui/commit/97d731643d191d345ab82541d50cf17491f6462c))
