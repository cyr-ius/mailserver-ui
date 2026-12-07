# Changelog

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
