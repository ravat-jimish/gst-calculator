export const statuses = {
  DRAFT: "Private draft",
  IN_REVIEW: "In review",
  APPROVED: "Approved privately",
};

export const audiences = {
  ALL: "All users",
  OWNERS: "Business owners",
  PAID: "Paid subscribers",
};

export function hasPlaceholders(text: string) {
  return /\[[^\]\n]+\]/.test(text);
}

export function reviewIssue(content: string, summary: string, date: string) {
  if (!content.trim() || /(?:^|\n)##\s+Private review notes\b/i.test(content))
    return "Provide policy text and remove any private review notes before approval.";
  if (hasPlaceholders(content) || hasPlaceholders(summary))
    return "Resolve the bracketed placeholders before approval.";
  if (!date || !summary)
    return "Add a proposed effective date and change summary before approval.";
  return null;
}
