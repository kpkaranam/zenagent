/**
 * Slack Block Kit Formatting Utilities (TASK-067)
 *
 * Converts internal message content and tool call results into Slack Block Kit
 * JSON structures.
 *
 * Reference: https://api.slack.com/block-kit
 */

// ---------------------------------------------------------------------------
// Block Kit type definitions
// ---------------------------------------------------------------------------

/** Slack mrkdwn text object. */
export interface MrkdwnTextObject {
  type: 'mrkdwn';
  text: string;
  verbatim?: boolean;
}

/** Slack plain_text text object. */
export interface PlainTextObject {
  type: 'plain_text';
  text: string;
  emoji?: boolean;
}

export type TextObject = MrkdwnTextObject | PlainTextObject;

/** Section block — primary content block. */
export interface SectionBlock {
  type: 'section';
  text: TextObject;
  block_id?: string;
}

/** Divider block — horizontal rule. */
export interface DividerBlock {
  type: 'divider';
  block_id?: string;
}

/** Context block — secondary metadata (sources, citations). */
export interface ContextBlock {
  type: 'context';
  elements: TextObject[];
  block_id?: string;
}

/** Button element (for interactive responses). */
export interface ButtonElement {
  type: 'button';
  text: PlainTextObject;
  action_id: string;
  value?: string;
  style?: 'primary' | 'danger';
}

/** Actions block — interactive button row. */
export interface ActionsBlock {
  type: 'actions';
  elements: ButtonElement[];
  block_id?: string;
}

/** Union of all supported block types. */
export type SlackBlock =
  | SectionBlock
  | DividerBlock
  | ContextBlock
  | ActionsBlock;

// ---------------------------------------------------------------------------
// Source / tool-call types passed in from the executor
// ---------------------------------------------------------------------------

/** A source/citation reference from RAG retrieval. */
export interface Source {
  documentName: string;
  chunkIndex: number;
  score: number;
}

/** Result of a single tool execution turn. */
export interface ToolCallResult {
  name: string;
  input: unknown;
  output: unknown;
}

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------

/** Maximum number of characters in a single Slack text block. */
const SLACK_TEXT_LIMIT = 3000;

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

/**
 * Truncate a string to the Slack text limit, appending an ellipsis when cut.
 */
function truncate(text: string, limit = SLACK_TEXT_LIMIT): string {
  if (text.length <= limit) return text;
  return `${text.slice(0, limit - 1)}…`;
}

/**
 * Build a mrkdwn section block.
 */
function section(text: string): SectionBlock {
  return {
    type: 'section',
    text: { type: 'mrkdwn', text: truncate(text) },
  };
}

/**
 * Build a divider block.
 */
function divider(): DividerBlock {
  return { type: 'divider' };
}

/**
 * Build a context block from an array of mrkdwn strings.
 */
function context(elements: string[]): ContextBlock {
  return {
    type: 'context',
    elements: elements.map((t) => ({ type: 'mrkdwn' as const, text: truncate(t, 2000) })),
  };
}

// ---------------------------------------------------------------------------
// Code-block detection
// ---------------------------------------------------------------------------

/** Regex that matches a fenced code block: ```[lang]\n...\n``` */
const FENCED_CODE_RE = /```[\w]*\n?[\s\S]*?```/g;

/**
 * Split `text` into an array of { type: 'text' | 'code', content } segments.
 * Code segments have already been wrapped in triple-backticks by the caller.
 */
interface TextSegment {
  type: 'text' | 'code';
  content: string;
}

function splitByCodeBlocks(text: string): TextSegment[] {
  const segments: TextSegment[] = [];
  let lastIndex = 0;

  for (const match of text.matchAll(FENCED_CODE_RE)) {
    const start = match.index!;
    if (start > lastIndex) {
      segments.push({ type: 'text', content: text.slice(lastIndex, start).trim() });
    }
    segments.push({ type: 'code', content: match[0] });
    lastIndex = start + match[0].length;
  }

  const remaining = text.slice(lastIndex).trim();
  if (remaining) {
    segments.push({ type: 'text', content: remaining });
  }

  return segments;
}

// ---------------------------------------------------------------------------
// Public API
// ---------------------------------------------------------------------------

/**
 * Convert a markdown-ish text string into an array of Slack Block Kit blocks.
 *
 * Rules applied:
 * - Fenced code blocks (triple-backtick) become mrkdwn section blocks that
 *   preserve the backtick wrapping (Slack renders them as code blocks).
 * - Text segments longer than SLACK_TEXT_LIMIT are split into multiple
 *   section blocks.
 * - Empty segments are dropped.
 *
 * @param text - The raw text content (may contain Markdown / mrkdwn).
 * @returns Array of SlackBlock objects.
 */
export function formatAsBlocks(text: string): SlackBlock[] {
  if (!text || !text.trim()) {
    return [section('_(empty response)_')];
  }

  const segments = splitByCodeBlocks(text);
  const blocks: SlackBlock[] = [];

  for (const seg of segments) {
    if (!seg.content) continue;

    if (seg.type === 'code') {
      // Keep backtick wrapping — Slack renders it as a code block in mrkdwn.
      blocks.push(section(seg.content));
    } else {
      // Split large text segments into multiple blocks.
      let remaining = seg.content;
      while (remaining.length > 0) {
        const chunk = remaining.slice(0, SLACK_TEXT_LIMIT);
        remaining = remaining.slice(SLACK_TEXT_LIMIT);
        blocks.push(section(chunk));
      }
    }
  }

  return blocks.length > 0 ? blocks : [section('_(empty response)_')];
}

/**
 * Format an array of tool call results as Slack Block Kit blocks.
 *
 * Each tool call is rendered as:
 *   - A section block with the tool name and input summary.
 *   - A context block with the truncated output.
 *   - A divider between calls.
 *
 * @param toolCalls - Array of tool execution results.
 * @returns Array of SlackBlock objects.
 */
export function formatToolCallBlocks(toolCalls: ToolCallResult[]): SlackBlock[] {
  if (!toolCalls || toolCalls.length === 0) return [];

  const blocks: SlackBlock[] = [];

  for (const tc of toolCalls) {
    const inputSummary = truncate(JSON.stringify(tc.input ?? {}), 500);
    const outputSummary = truncate(JSON.stringify(tc.output ?? {}), 800);

    blocks.push(section(`*Tool:* \`${tc.name}\`\n*Input:* \`\`\`${inputSummary}\`\`\``));
    blocks.push(context([`*Output:* ${outputSummary}`]));
    blocks.push(divider());
  }

  // Remove trailing divider.
  if (blocks.length > 0 && blocks[blocks.length - 1]!.type === 'divider') {
    blocks.pop();
  }

  return blocks;
}

/**
 * Create a rich response block structure with optional source citations.
 *
 * Structure:
 *   - Content blocks (via formatAsBlocks).
 *   - Divider (when sources are present).
 *   - Context block listing source citations.
 *
 * @param content - Main response text.
 * @param sources - Optional RAG source citations.
 * @returns Array of SlackBlock objects.
 */
export function createRichResponse(content: string, sources?: Source[]): SlackBlock[] {
  const blocks: SlackBlock[] = [...formatAsBlocks(content)];

  if (sources && sources.length > 0) {
    blocks.push(divider());

    const citationTexts = sources.map((s) => {
      const pct = Math.round(s.score * 100);
      return `*${s.documentName}* (chunk ${s.chunkIndex}, relevance ${pct}%)`;
    });

    blocks.push(context([`*Sources:* ${citationTexts.join(' · ')}`]));
  }

  return blocks;
}
