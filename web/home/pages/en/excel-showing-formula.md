title: Excel showing formula instead of result: 5 fixes
description: Your Excel cell shows =SUM(A1:A5) instead of the total? The 5 causes, how to tell them apart, and how to fix one cell or a whole column.
updated: 2026-12-16
same: excel-formule
---
# Excel shows the formula instead of the result

Nine times out of ten it is one of two things: Show Formulas is switched on (every cell on the sheet shows its formula), or the cell is formatted as **Text** (only one cell or one column is affected). Here are the five causes, most common first, and how to fix each one.

## Tell the cause in 10 seconds

| What you see | Likely cause |
|---|---|
| Every formula on the sheet is visible and the columns look wider | 1. Show Formulas is on |
| One cell or one column, often with a small green triangle | 2. Cell formatted as Text |
| The formula starts with an apostrophe in the formula bar | 3. Apostrophe in front |
| The formula starts with a space, or has no = sign | 4. Missing or misplaced = |
| The result shows but no longer changes | Not this problem: see manual calculation below |

## 1. Show Formulas is switched on

On the **Formulas** tab, click **Show Formulas** to turn it off. The shortcut is Ctrl + ` (the key left of 1 on a US keyboard), which is easy to press by accident. It only affects the sheet you are on.

## 2. The cell is formatted as Text

Excel then treats whatever you type as text, formulas included.

1. Select the cell.
2. **Home**, **Number** group: choose **General**.
3. Click in the formula bar and press **Enter**: changing the format is not enough, the formula has to be entered again.

**For a whole column:** select it, set it to **General**, then **Data** › **Text to Columns** › **Finish**. Excel re-enters every cell at once.

Columns imported from other software or a CSV file often arrive as Text: it is the most common cause with pasted data.

## 3. An apostrophe in front of the formula

A leading apostrophe (') tells Excel "this is text". It does not show in the cell, only in the formula bar. Delete it and press **Enter**.

## 4. The = sign is missing, or something comes before it

A formula must start exactly with **=**. A space before it, or a word such as "Total =SUM(…)", turns it into text. Fix the start and press **Enter**.

## 5. The formula was pasted from somewhere else

A formula copied from a PDF, an email or a web page can contain curly quotes or a non-breaking space. Type the start of the formula again by hand.

## Things that look like this but are not

- **The result does not update:** calculation is set to manual. **Formulas** › **Calculation Options** › **Automatic**.
- **The cell shows #######:** the column is too narrow. Widen it.
- **The cell shows #NAME? or #VALUE!:** the formula is being calculated, but it contains an error.

## Or let Lemai show you

In the Lemai app for [Mac or Windows](/download/), ask "Excel shows my formula instead of the result" and choose the live guide: a cursor points to each click on your own screen, and you do the clicking. In the [browser](/app/), you get written steps. Free for up to 20 questions a day.

## Questions

### Why does changing the format to General do nothing?

Excel does not recalculate a cell until it is entered again. Click in the formula bar and press Enter, or use Data › Text to Columns for a whole column.

### How do I fix a whole column at once?

Select the column, set it to General, then Data › Text to Columns › Finish.

### Is it the same in Excel for Mac and on the web?

Yes for the causes and fixes. On a Mac, the Show Formulas shortcut is Cmd + `.

### Why does it keep happening on every import?

The source file sets the column to text. Set the destination columns to General before importing, or use Data › From Text/CSV to choose each column's type.
