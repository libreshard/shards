# LibreShard gallery

The shards and connectors listed in [LibreShard](https://libreshard.com)'s gallery: in the app
(**Shards → Explore the gallery**, **Connectors → Explore the gallery**) and on
[libreshard.com/gallery](https://libreshard.com/gallery/).

Each one has an entry here, `shards/<id>.json` or `connectors/<id>.json`, with what the gallery
shows and where its file is. **The file stays with its author** (a GitHub release, your own site):
the entry pins its sha256, so LibreShard only installs the exact file that was reviewed. Every
change is a pull request, and every pull request is reviewed (see [POLICY.md](POLICY.md)).

## Publish your shard

1. Finish your shard and try it in LibreShard ([how to make a shard](https://libreshard.com/docs/create-a-shard/)).
   Set `license`, `url` and `minAppVersion` in its `manifest.json`.
2. Publish its `.libreshard` file somewhere it will stay, with an `https://` address that downloads
   the file directly. A GitHub release asset is a good choice. Use a new address for every version
   (a release per version), so an entry never points to a file that changed.
3. Fork this repository and add `shards/<id>.json` (the shard's `id`):

   ```json
   {
     "id": "my-shard",
     "name": "My shard",
     "author": "Your name",
     "description": "One line about what it does, up to 160 characters",
     "icon": "🎛️",
     "version": "1.0.0",
     "minAppVersion": "0.5.0",
     "license": "MIT",
     "url": "https://github.com/you/my-shard",
     "tags": ["streaming"],
     "screenshot": "screenshots/my-shard.png",
     "keys": ["ctrl+s", "f13"],
     "apps": ["obs"],
     "download": {
       "url": "https://github.com/you/my-shard/releases/download/v1.0.0/my-shard-1.0.0.libreshard",
       "sha256": "…",
       "size": 12345
     }
   }
   ```

4. Optionally add a screenshot, `screenshots/<id>.png` (or `.webp`, `.jpg`), up to 500 KB, of the
   shard on a tablet.
5. Open a pull request. The checks run by themselves; then a maintainer reviews the shard.

To publish a new version, open a pull request that changes `version`, `keys` if they changed, and
`download`. LibreShard tells people who installed the shard from the gallery (or the same shard by
the same author) that a new version is out, and shows what changed before updating.

### The fields

| Field | Required | What it is |
|---|---|---|
| `id`, `name`, `author`, `version`, `icon`, `minAppVersion`, `license` | yes (`icon`, `minAppVersion` no) | The same as in the shard's `manifest.json`. `license` is required here: an SPDX identifier (`MIT`, `GPL-3.0-or-later`…) or `LicenseRef-Proprietary`. |
| `description` | yes | One line, up to 160 characters. |
| `url` | no | The shard's page: its repository or your site. `https://` only. |
| `tags` | yes | One to three of `games`, `streaming`, `creative`, `video`, `audio`, `office`, `development`, `desktop`, `accessibility`, `other`. |
| `screenshot` | no | `screenshots/<id>.png`, `.webp` or `.jpg`, up to 500 KB. |
| `keys` | yes | Exactly the manifest's `permissions.keys`: the gallery shows them before anyone downloads the shard. |
| `apps` | if the manifest has them | Exactly the manifest's `apps`. |
| `download` | yes, for free shards | `url` (`https://`, downloads the file directly), `sha256` (from `sha256sum`, or `Get-FileHash` on Windows, in lowercase) and `size` in bytes. |
| `paid`, `price`, `buyUrl` | for paid shards | See "Paid shards" in [POLICY.md](POLICY.md). |

The checks compare the entry with the downloaded file: sha256 and size, LibreShard's own install
checks, and `id`, `name`, `author`, `version`, `icon`, `minAppVersion`, `license`, `keys` and `apps`
against its manifest. Run them yourself with `node tools/check.mjs` (fields only), or with
`--download` and `LIBRESHARD_DIR` pointing at a checkout of the LibreShard app with `npm ci` done.

## Publish your connector

A connector is code that runs on the PC and links LibreShard to a program or a service (see
[how to make a connector](https://github.com/libreshard/libreshard/blob/main/docs/connectors.md)).
It can reach the addresses in its manifest's `connect` and read the files in its `files`, so its
**code is read** before it's listed, and again at every new version (see
[POLICY.md](POLICY.md#connectors)). Connectors in the gallery are always free.

1. Publish the connector's code in a public repository, readable as written (not minified or
   bundled), with a tag for each version.
2. Publish its `.libreshard` file as for a shard (a GitHub release per version is a good choice).
3. Fork this repository and add `connectors/<id>.json` (the connector's `id`), **from the GitHub
   account the entry names**: only that account can publish a connector's versions.

   ```json
   {
     "id": "my-connector",
     "name": "My connector",
     "author": "Your name",
     "github": "you",
     "description": "One line about what it links, up to 160 characters",
     "icon": "🔌",
     "version": "1.0.0",
     "minAppVersion": "0.8.2",
     "license": "MIT",
     "url": "https://github.com/you/my-connector",
     "source": "https://github.com/you/my-connector/tree/v1.0.0",
     "tags": ["streaming"],
     "connect": ["ws://127.0.0.1:{port}"],
     "files": 0,
     "download": {
       "url": "https://github.com/you/my-connector/releases/download/v1.0.0/my-connector-1.0.0.libreshard",
       "sha256": "…",
       "size": 12345
     }
   }
   ```

4. Optionally add a screenshot, `screenshots/<id>.png` (or `.webp`, `.jpg`), up to 500 KB.
5. Open a pull request. The checks run by themselves; then a maintainer reads the code.

To publish a new version, open a pull request from the same account that changes `version`,
`source`, `connect` and `files` if they changed, and `download`. LibreShard tells people who
installed the connector from the gallery that a new version is out, and shows what changed
(destinations, files, secrets, actions) before updating.

A connector and a shard may share an id (an `obs` shard and an `obs` connector): they are separate
entries.

### The fields

The same as a shard's, without `keys`, `apps` or paid fields, and with:

| Field | Required | What it is |
|---|---|---|
| `github` | yes | Your GitHub login, without `@`. Pull requests that add or change the entry must come from this account; only a maintainer can change it. LibreShard shows it on the card. |
| `source` | yes | The `https://` address of the code at this version (a tag, a commit). The gallery links to it. |
| `connect` | yes | Exactly the manifest's `connect` addresses, as written there (`[]` if none): the gallery shows them before anyone downloads the connector. |
| `files` | if the manifest has them | How many entries the manifest's `files` has. |
| `download` | yes | As for a shard. |

The checks also make sure the file is a connector, that its code is readable (no line longer than
1000 characters), and print what a reviewer reads: destinations, files, secrets and the code with
its size.

## License

The tools in this repository are under the [Apache License 2.0](LICENSE). By submitting an entry you
agree that its text may be published in the gallery, in the app and on libreshard.com, and that its
screenshot may be shown there; both stay yours otherwise. Each shard and connector has its own
license, given in its entry.
