// Tells whether a shell command only reads, for the reviewer subagent's hook. It knows
// a small part of the shell's language and turns down everything else.

const READING_COMMANDS = ["cat", "cd", "cut", "diff", "echo", "grep", "head", "ls", "pwd", "tail", "tr", "wc"];
const READING_GIT_COMMANDS = [
  "blame",
  "cat-file",
  "diff",
  "grep",
  "log",
  "ls-files",
  "ls-tree",
  "merge-base",
  "rev-list",
  "rev-parse",
  "show",
  "status",
];

export const ALLOWED_COMMANDS = [
  `git (${READING_GIT_COMMANDS.join(", ")}, branch --show-current)`,
  ...READING_COMMANDS,
].join(", ");

const SPACE = /[ \t]+/y;
const SEPARATOR = /&&|\|\||[;|\n]/y;
const HARMLESS_REDIRECT = /2>(?:&1|\/dev\/null)(?=[\s;|]|$)/y;

const SINGLE_QUOTED = /'[^']*'/;
// A $ only counts as text where the shell can't read a variable or a command into it.
const DOUBLE_QUOTED = /"(?:[^"\\$`]|\\.|\$(?=["\s|)\\]))*"/;
const ESCAPED = /\\./;
const PLAIN = /[^\s'"\\$`<>&|;(){}#]|\$(?=\s|$)/;
const WORD = new RegExp(
  `(?:${[SINGLE_QUOTED, DOUBLE_QUOTED, ESCAPED, PLAIN].map((part) => part.source).join("|")})+`,
  "y",
);

function matchAt(pattern, text, at) {
  pattern.lastIndex = at;
  return pattern.exec(text)?.[0];
}

/** The word as the command receives it, so that quotes can't hide an option. */
function unquote(word) {
  return word.replace(
    /'([^']*)'|"((?:\\.|[^"\\])*)"|\\(.)/g,
    (_, single, double, escaped) => single ?? double?.replace(/\\(["\\$`])/g, "$1") ?? escaped,
  );
}

/** Splits a command line into commands, each a list of words. Null if it holds anything this doesn't know. */
function splitCommands(line) {
  const commands = [[]];
  let at = 0;
  while (at < line.length) {
    const skipped = matchAt(SPACE, line, at) ?? matchAt(HARMLESS_REDIRECT, line, at);
    const separator = skipped ? undefined : matchAt(SEPARATOR, line, at);
    const word = skipped || separator ? undefined : matchAt(WORD, line, at);
    if (separator) commands.push([]);
    if (word) commands.at(-1).push(unquote(word));

    const token = skipped ?? separator ?? word;
    if (!token) return null;
    at += token.length;
  }
  return commands.filter((words) => words.length > 0);
}

// Git's other options before its command are turned down, because -c can make git run any program.
function skipGitOptions(words) {
  if (words[0] === "--no-pager") return skipGitOptions(words.slice(1));
  if (words[0] === "-C") return skipGitOptions(words.slice(2));
  return words;
}

function gitOnlyReads(words) {
  const [command, ...options] = skipGitOptions(words);
  if (command === "branch") return options.join(" ") === "--show-current";
  if (!READING_GIT_COMMANDS.includes(command)) return false;
  // Git accepts shortened options, so --ou is --output, which writes a file.
  if (options.some((option) => option.startsWith("--ou"))) return false;
  // git grep -O, or --open-files-in-pager, runs the program it names.
  return command !== "grep" || !options.some((option) => /^(--op|-[^-]*O)/.test(option));
}

function onlyReads([program, ...options]) {
  return program === "git" ? gitOnlyReads(options) : READING_COMMANDS.includes(program);
}

export function isReadOnlyCommand(line) {
  const commands = splitCommands(line);
  return commands !== null && commands.length > 0 && commands.every(onlyReads);
}
