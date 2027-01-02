/** Hint under a receipt number: the next free one, or which numbers of the book the typed one would leave unused. Only a notice. */
export function receiptNoHint(book, typed) {
  if (!book) return undefined;
  const no = Number(typed);
  if (!book.nextNo || !no || no <= book.nextNo) return `पुढील: ${book.nextNo ?? '—'}`;
  const last = no - 1;
  return (
    <span className="font-medium text-amber-700 dark:text-amber-400">
      ⚠ पुढील क्रमांक {book.nextNo} आहे. {last === book.nextNo ? `क्र. ${last} न वापरलेला राहील.` : `क्र. ${book.nextNo} ते ${last} मधील न वापरलेले क्रमांक सुटतील.`}
    </span>
  );
}
