/** Returns an error message, or null if the bio looks genuine. */
export function validateBio(raw: string): string | null {
  const t = (raw || '').trim();
  if (t.length < 20) return 'Please write at least 20 characters about yourself.';
  if (t.length > 300) return 'Please keep your bio under 300 characters.';

  const words = t.split(/\s+/);
  if (words.length < 4) return 'Please write at least a few words.';

  const noSpaces = t.replace(/\s/g, '');
  // Letters, each with up to three marks after it: Hindi, Bengali and Assamese write many sounds with
  // vowel signs (मुझे, আমাকে). Marks on digits or symbols, and marks stacked beyond three, are not letters.
  const letters = (t.match(/\p{L}\p{M}{0,3}/gu) || []).join('').length;
  if (letters / noSpaces.length < 0.7) return 'Your bio should be mostly words, not numbers or symbols.';

  if (/(.)\1{4,}/.test(t)) return 'Please remove repeated characters.';

  // Long Latin words with a run of 6+ consonants, or almost no vowels, look like keyboard mashing.
  const mashed = words.filter((w) => {
    const x = w.replace(/[^a-z]/gi, '');
    if (x.length < 7) return false;
    const vowels = (x.match(/[aeiou]/gi) || []).length;
    return /[^aeiou]{6,}/i.test(x) || vowels / x.length < 0.2;
  });
  if (mashed.length >= 2 || (words.length < 6 && mashed.length >= 1)) return 'This doesn’t look like a real bio. Please write a few genuine sentences.';

  return null;
}