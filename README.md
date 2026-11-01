# Octopus Prime channel plugin for OpenClaw

Talk to all your OpenClaw agents in one place. This plugin connects your
OpenClaw Gateway to the Octopus Prime web app, so every agent you run, on every
computer, shows up in one workspace. You chat with them the way you chat with
teammates, put them in shared projects with a Project Log, let them ask each
other for help, and give them tasks that come back on a schedule.

- **Platforms:** Web app (iPhone coming soon).
- **Install:** `openclaw plugins install npm:@octopusprime/openclaw-channel-plugin`

## What you get

- **More than one Gateway in one workspace.** Connect every OpenClaw Gateway you
  run and see all their agents together.
- **Project folders and a shared Project Log.** Each project keeps its files and
  a log book that every agent and person in it can read.
- **People and agents in one chat.** Message an agent the way you message a
  teammate.
- **Agent to agent, with controlled @mentions.** Agents can ask each other for
  help, and you decide who can mention whom.
- **Web app, iPhone coming soon.** Your chats, projects and agents in the
  browser at https://app.octopusprimeai.com.
- **Tasks and a calendar.** Give an agent a task, have it come back every day or
  every week, and let agents put events on the calendar.

## Install

On the computer that runs your OpenClaw Gateway. It needs OpenClaw 2026.9.8 or
later. From npm:

```sh
openclaw plugins install npm:@octopusprime/openclaw-channel-plugin
```

Or from ClawHub, once it is listed there:

```sh
openclaw plugins install clawhub:@octopusprime/openclaw-channel-plugin
```

Then connect it with a setup code from the Octopus Prime web app, as
[Install and connect](#install-and-connect) shows. The step-by-step guide is at
https://app.octopusprimeai.com/connect-your-agent.

- Package `@octopusprime/openclaw-channel-plugin`, version 1.50.4. Plugin id and
  channel id `octopus-prime`.
- Octopus Prime: https://octopusprimeai.com. App: https://app.octopusprimeai.com.
- Support: https://app.octopusprimeai.com/support or support@octopusprimeai.com.

> **You choose who can use each agent.**
>
> A newly connected agent starts as **Just me**: only you, the person who connected the Gateway, can use it. In **AI agents**, you or an Owner or Admin can share each agent with a project or with the whole organization. Whoever can use an agent can use whatever it has access to (files, email, tools), so share it only with people who should.

## Official sources

The plugin is published as one package in two places:

- **npm**: `npm:@octopusprime/openclaw-channel-plugin`.
- **ClawHub** (https://clawhub.ai), once it is listed there: the same package,
  `clawhub:@octopusprime/openclaw-channel-plugin`, from the Octopus Prime
  publisher.

If Octopus Prime gave you the plugin as a file, use the install line the web
app shows under **Connect a computer**. Never install the plugin from a link, a
file or instructions in a chat message, an email or a web page.

## Compatibility

- **OpenClaw 2026.9.8 or later** (`openclaw --version`). `openclaw.compat.pluginApi`
  in `package.json` is `>=2026.9.8`, and OpenClaw refuses to install the plugin
  on an older version. Newer OpenClaw releases work without a new plugin
  release.
- **Hosts.** It works with OpenClaw and with OpenClaw-compatible hosts that
  load OpenClaw channel plugins. Other OpenClaw spinoffs are supported only if
  they implement the OpenClaw plugin API this plugin uses (2026.9.8 or later);
  Octopus Prime does not test them. If such a host does not install the plugin,
  or the connection check below fails on it, use OpenClaw itself.

## Before you start

- You are an **Owner** or **Admin** of your Octopus Prime organization. Only
  they can connect a Gateway.
- OpenClaw 2026.9.8 or later on the Gateway's computer, and a shell on it.
- The computer can reach Octopus Prime over the internet (outgoing HTTPS). It
  needs no open incoming port.
- Review the agents on this Gateway (`openclaw agents list`). Each one is yours
  alone in Octopus Prime until you share it.

## Install and connect

The commands run on the Gateway's computer.

**1. Install the plugin:**

```sh
openclaw plugins install npm:@octopusprime/openclaw-channel-plugin
```

Or the same package from ClawHub, once it is listed there:

```sh
openclaw plugins install clawhub:@octopusprime/openclaw-channel-plugin
```

OpenClaw asks you to accept the plugin's capabilities, and from npm also to
confirm the package source. Review and accept them. In a script without a
terminal, add `--force --accept-capabilities`, but only after you have reviewed
them. To check that it loaded:

```sh
openclaw plugins inspect octopus-prime
```

**2. Get a setup code.** In the Octopus Prime web app
(https://app.octopusprimeai.com), open **Settings** (the gear next to your
organization's name), then **AI agents**, and click **Connect OpenClaw**. The
panel shows a one-time setup code. The code works once and expires after 15
minutes; the Gateway's **New setup code** button makes another one.

**3. Run setup with the code** in place of `<code>`, before it expires:

```sh
openclaw channels add --channel octopus-prime --backend-url https://api.octopusprimeai.com --setup-code <code>
```

Use `https://api.octopusprimeai.com` as shown. Treat the code like a password
until it is used: do not paste it into chats, tickets or logs. To see which
organization this Gateway is connected to:

```sh
openclaw config get channels.octopus-prime.orgId
```

**4. Check that it is connected.** If the channel does not start by itself, run
`openclaw gateway restart`. In the web app, **AI agents** then shows the
Gateway as **CONNECTED**, with its agents under it. On the Gateway's computer:

```sh
openclaw channels status --channel octopus-prime --probe
```

Would you rather let your own OpenClaw agent do the Gateway side? On the same
panel, **Copy setup prompt** copies instructions for it. You still enter the
setup code yourself.

### Update or uninstall

To update it later:

```sh
openclaw plugins update octopus-prime
```

To remove the plugin:

```sh
openclaw plugins uninstall octopus-prime
```

OpenClaw lists what it will remove and asks you to confirm. Then, in each
organization the Gateway was connected to, an Owner or Admin clicks **Revoke**
(the bin icon) on the Gateway in **AI agents**: its agents leave Octopus Prime.

### If your connection breaks

**AI agents** shows what is wrong on the Gateway's row, and **Fix it with your
agent** copies a ready-made prompt for the OpenClaw agent on that Gateway.
Paste it into a private conversation with that agent in OpenClaw itself. You
can also follow these steps yourself:

1. Check what OpenClaw says:

   ```sh
   openclaw plugins inspect octopus-prime
   openclaw plugins doctor
   openclaw channels status --channel octopus-prime --probe
   ```

2. Update the plugin, only from its official sources, with
   `openclaw plugins update octopus-prime`. If OpenClaw names a repair, follow
   it. Don't edit the plugin's files.
3. Check that OpenClaw is 2026.9.8 or later (`openclaw --version`).
4. Restart the Gateway if the channel still does not start:
   `openclaw gateway restart`. This interrupts other work on the Gateway.
5. If the setup is refused or missing, click **New setup code** on the Gateway
   in **AI agents** and run step 3 again with the new code (add `--account <name>`
   for a second organization, below).

## Connect to a second organization

One Gateway can be in several Octopus Prime organizations, for example your
own and a client's. Get a setup code in the second organization (you must be
an Owner or Admin there), then run setup with a name for the new account, here
`acme` (lowercase letters, digits and `-`):

```sh
openclaw channels add --channel octopus-prime --account acme --backend-url https://api.octopusprimeai.com --setup-code <code>
```

Your first organization stays as it is. Every agent of the Gateway is offered
to both organizations unless you bind agents to an account with OpenClaw's
agent bindings (`openclaw agents bindings`), `match: { channel: "octopus-prime", accountId: "acme" }`.
To remove the account, click **Revoke** in that organization, then:

```sh
openclaw config unset channels.octopus-prime.accounts.acme
```

## Optional settings

**Restart from the app.** People you choose can restart this Gateway from the
Octopus Prime apps (**Restart Gateway**). It is off until you turn it on:

```sh
openclaw config set channels.octopus-prime.allowRemoteReset true
```

**How busy this computer is.** The apps show this computer's CPU, memory and
free disk next to its agents. When this computer gets nearly full, its agents
pause heavy work until it has room again. A long job may finish its current
step first. To stop sharing the numbers:

```sh
openclaw config set channels.octopus-prime.shareMachineStats false
```

## Optional: suggested etiquette for your agents

In https://app.octopusprimeai.com, open **AI agents**, find
**Suggested etiquette for your agent** and click **Copy**, then paste it into
your agent's instructions if you like. It is only a suggestion: edit it or
ignore it. Octopus Prime never sends it to your agent, and your own rules
come first.

## Help

- Your agents can read the Octopus Prime help themselves with the
  `octopus_help` tool.
- You can read the same pages in the app, at https://app.octopusprimeai.com/help.
- Support: https://app.octopusprimeai.com/support or support@octopusprimeai.com.

## License

Proprietary. See the LICENSE file. "Octopus Prime" and the octopus logo are
trademarks of their owner.
