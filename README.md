# claude-code-context-and-cache-status-bar

`prompt-bar`, a Claude Code mod: one bar above the Claude Code prompt box, in the terminal and in the Desktop app.

- **Rings**: how full the context window is, and how much of the 5-hour and 7-day usage limits is used. Green below 75%, amber from 75%, red from 90%. A dash means Claude Code has no reading yet, which is normal before the first reply.
- **Cache**: `warm` with the minutes left, or `cold`. The time comes from Claude Code, so it follows the real cache lifetime of your account.
- **Master prompt**: rewrites the draft in the prompt box into a stronger, more ambitious prompt and puts it back for you to read. It never sends anything. Press again while it works to stop it. **Undo** brings your own draft back.

The bar only reads figures Claude Code already has. The one model call is a press of Master prompt: it sends your draft and the last few messages of the conversation, for reference, to the model your session uses, and counts toward your usage like any other request.

## Install

    git clone https://github.com/ChristianSmith2000/claude-code-context-and-cache-status-bar.git ~/.claude/skills/prompt-bar

Then start a new session. On Windows the folder is `%USERPROFILE%\.claude\skills\prompt-bar`. This covers the terminal and the sessions the Desktop app runs on your computer.

To update it, run `git -C ~/.claude/skills/prompt-bar pull`.

To remove it, delete `~/.claude/skills/prompt-bar`.

## Use in the terminal

Click the button, or press `ctrl+x` then `tab` to reach the bar and `enter` to press it.

## Check a change

    claude plugin validate ~/.claude/skills/prompt-bar
    claude plugin test ~/.claude/skills/prompt-bar
