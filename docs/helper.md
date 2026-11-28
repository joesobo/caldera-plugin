# Link helper

The helper turns a raw Mermaid file into a link that opens an editable copy in Caldera. Agents use it through the shared skill. You can also run it directly with Node.js 22 or later.

## Try the example

Clone this repository and run these commands in a terminal:

```sh
git clone https://github.com/joesobo/caldera-plugin.git
cd caldera-plugin
node skills/caldera/scripts/link.mjs examples/quickstart.mmd
```

Open the printed URL in your browser. The helper prints the link without launching a browser or changing the source file.

## Commands

Run these from the repository root. Replace `diagram.mmd` with your source file.

```sh
node skills/caldera/scripts/link.mjs diagram.mmd
node skills/caldera/scripts/link.mjs --help
```

| Option | Behavior |
| --- | --- |
| `--compression auto` | Compress the snapshot when it makes the link shorter. This is the default. |
| `--compression none` | Encode the snapshot without compression. |
| `--base https://example.com/` | Use another HTTP(S) Caldera installation. |
| `--` | Treat the following argument as a filename, including a name starting with a dash. |
| `-` or no filename | Read UTF-8 source from standard input. |

For example, in a macOS or Linux shell:

```sh
node skills/caldera/scripts/link.mjs - < diagram.mmd
```

A successful command prints one URL to standard output and exits with status zero. Errors go to standard error and return a nonzero status.

## Files and limits

Use a raw Mermaid file such as `.mmd`. The helper preserves UTF-8 source, including comments, Unicode, byte order marks, whitespace, and CRLF line endings. It encodes the source without parsing Mermaid syntax.

Markdown notes use Caldera's file workflow: choose **Open**, select the `.md` file, then choose a Mermaid block. The helper rejects Markdown filenames, fences, and headings so that it cannot silently drop the note's text. To link one chosen block, save that block's exact Mermaid source as a separate `.mmd` file.

| Limit | Maximum |
| --- | --- |
| Complete URL | 16,000 characters |
| Source | 50,000 JavaScript string characters |
| Input and decoded snapshot JSON | 1,000,000 bytes each |

If a link exceeds a limit, open the source file in Caldera. Files remain subject to the editor's supported syntax and file limits. Do not shorten a diagram only to fit a URL.

## Link format

Links use Caldera's version 2 snapshot format: `#caldera=2.j.<base64url>` for JSON or `#caldera=2.d.<base64url>` for zlib-compressed JSON. The payload contains `{ version: 2, source }`. Source remains in the URL fragment and is readable by anyone holding the link.

The helper makes no network requests. Opening a link loads Caldera normally and creates an independent diagram copy. It does not establish file synchronization.
