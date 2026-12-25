# dsh-taiga

A [Taiga](https://taiga.io) plugin for DeepSeek Harness (DSH). It lets your agents read and update Taiga projects, sprints, user stories, tasks, issues and epics from a normal chat.

## Features

- **12 agent tools** for browsing projects and for finding, creating, updating and commenting on work items
- **Settings panel** in the DSH Web GUI for the server URL and sign-in
- **Automatic token renewal** when Taiga provides a refresh token
- **Self-hosted servers**, including Taiga under a subpath such as `https://example.com/taiga`
- **No runtime dependencies** and no build step

## Requirements

- DeepSeek Harness `^0.3.0-rc.4` with the Web GUI
- A Taiga account on a server that DSH can reach

## Installation

In the DSH Web GUI, open **Plugins → Add plugin** and enter the repository:

```text
github:mohammad-bagher-hosseini/dsh-taiga
```

To install from a local copy, clone the repository and enter the absolute path of its directory instead.

## Setup

1. Refresh the page and open **Settings → Taiga** (or **Plugins → Taiga**).
2. Enter your **Server URL** and select **Save URL**. The default is Taiga's hosted service, `https://api.taiga.io`.
3. Sign in with your username and password, or switch to **Auth token** to paste an existing token.
4. The status card should read **Connected · Signed in as …**.

The server URL is the address that serves `/api/v1/`, without that suffix. For Taiga's hosted service that is `https://api.taiga.io`, not the address you open in the browser.

## Usage

The tools are available to agents as soon as the plugin is enabled. Ask in plain language:

- "Show the open tasks in project `my-project`"
- "Read user story #42 in `my-project` and summarise the comments"
- "Create an issue in `my-project` titled 'Login page is blank'"
- "Comment on issue #17 that the fix is ready for review"

The plugin does not add slash commands.

## Tools

| Tool | What it does | Changes Taiga |
|---|---|---|
| `taiga_status` | Check the connection and the signed-in user | No |
| `taiga_login` | Sign in and store the token ([see Security](#security)) | No |
| `taiga_logout` | Remove the stored token | No |
| `taiga_list_projects` | List projects | No |
| `taiga_get_project` | Get a project's statuses, types, priorities, members and sprints | No |
| `taiga_list_milestones` | List sprints | No |
| `taiga_list_items` | List stories, tasks, issues or epics, filtered by sprint, status, assignee or tag | No |
| `taiga_get_item` | Get one item with its recent comments, by ID or `#ref` | No |
| `taiga_create_item` | Create a story, task, issue or epic | **Yes** |
| `taiga_update_item` | Update an item | **Yes** |
| `taiga_comment` | Comment on an item | **Yes** |
| `taiga_request` | Call any other `/api/v1/` endpoint, including `DELETE` | **Yes** |

## Configuration

The settings panel is enough for normal use. These options are also available:

| Setting | Where | Purpose |
|---|---|---|
| `baseUrl` | Config of the `taiga` plugin row | Taiga server URL; **Save URL** writes this |
| `TAIGA_URL` | Environment variable | Server URL when `baseUrl` is not set |
| `TAIGA_AUTH_TOKEN` | DSH credential or environment variable | Token to use when nobody is signed in for the current server; it is not renewed automatically |

## Security

- **Agents act with your Taiga permissions.** They can create, edit and, through `taiga_request`, delete anything your account can. The plugin itself does not ask for confirmation, so use an account with limited permissions if that matters to you.
- **Sign in through the settings panel, not in chat.** Chat messages and `taiga_login` arguments are kept in the DSH session log.
- Your password is sent to Taiga to sign in and is not stored. The token is kept in the DSH credential store under `dsh-taiga/default`, not in configuration files.
- A stored token is only sent to the server it was issued for. Changing the server URL requires signing in again.
- Use an `https://` server URL. Plain `http://` is accepted but sends your password and token unencrypted.
- The panel's own endpoints require an authenticated DSH session.

Select **Sign out** before uninstalling if you want the stored token removed; uninstalling does not delete it.

## Troubleshooting

| Message | What to do |
|---|---|
| **Cannot reach Taiga server** | Check the URL, and that the machine running DSH can reach it (VPN, firewall, certificate). |
| **Server reachable · Not signed in** | Sign in. If you were signed in before, the token has expired and could not be renewed. |
| **Stored credentials belong to …** | The server URL changed. Sign in again for the new server. |
| The panel is missing or looks outdated | Refresh the page and check that the plugin is enabled under **Plugins**. |

## Development

```bash
node --test
```

The tests run the plugin against a fake Taiga server, so they need no account or network access.

| Path | Contents |
|---|---|
| `index.js` | Plugin entry point |
| `client.js` | Settings panel (browser) |
| `lib/client.js` | Taiga API client, sign-in and token renewal |
| `lib/tools.js` | Agent tool definitions |
| `lib/http.js` | Endpoints used by the settings panel |
| `cordis.patch.yml` | Registers the plugin and its default config |
| `test/` | Tests |

After changing a file, turn the plugin off and on under **Plugins** to reload it.

## License

[MIT](LICENSE)
