title: How to make a pivot table in Excel in 5 steps, with an example
description: Create a pivot table in Excel step by step: prepare the data, drag the fields, switch Sum to Count, refresh. A worked example with sales by city.
updated: 2026-12-16
same: tcd
---
# How to make a pivot table in Excel

A pivot table sums up a long list in a few clicks: total sales by city, number of orders by month, average by salesperson. Select your data, **Insert** › **PivotTable**, then drag fields into the Rows and Values areas. Here are the details, with an example.

## The example

A shop records each sale on one row:

| Date | City | Product | Seller | Amount (MAD) |
|---|---|---|---|---|
| 02/12/2026 | Casablanca | Kaftan | Salma | 1,200 |
| 02/12/2026 | Rabat | Babouches | Youssef | 350 |
| 03/12/2026 | Casablanca | Babouches | Salma | 300 |
| 04/12/2026 | Marrakech | Kaftan | Youssef | 1,450 |

We want the total by city, then by city and product.

## 1. Prepare the data

- One header row at the top, one title per column, no empty header.
- No total rows and no blank rows in the middle.
- Amounts stored as numbers, not text (otherwise Excel counts them instead of adding them).

Tip: click in the data, then **Home** › **Format as Table** (Ctrl + T). New rows will then be picked up automatically.

## 2. Insert the pivot table

Click in your data, **Insert** › **PivotTable**. Check the range, choose **New Worksheet**, then **OK**.

## 3. Drag the fields

The **PivotTable Fields** pane opens on the right, with four areas:

| Area | What it does | In the example |
|---|---|---|
| Rows | One row per value | City |
| Columns | One column per value | Product |
| Values | The calculation | Amount (MAD) |
| Filters | Filters the whole table | Seller |

Drag **City** to Rows and **Amount (MAD)** to Values: you have the total by city. Add **Product** to Columns to cross city and product.

## 4. Change the calculation

Excel **sums** numbers. To count sales or take an average: click the field in Values › **Value Field Settings** › choose **Count** or **Average**. In the same window, **Number Format** lets you show amounts without decimals.

To group dates by month: right-click a date in the pivot table › **Group** › **Months**.

## 5. Refresh after a change

A pivot table does not update by itself. After editing or adding data: right-click in the pivot table › **Refresh**.

## Common mistakes

- **"Count of Amount" instead of "Sum":** a cell in the column is empty or stored as text. Fix it, then refresh.
- **New rows don't show up:** the range doesn't include them. Use a table (step 1), or **PivotTable Analyze** › **Change Data Source**.
- **"The PivotTable field name is not valid":** a column has no header.

## Or let Lemai show you

In the Lemai app for [Mac or Windows](/download/), ask "make a pivot table of sales by city": the live guide points to each click on your screen. You can also send your file in the chat and ask for the analysis directly.

## Questions

### What is the difference between a pivot table and a filter?

A filter hides rows. A pivot table calculates: it adds, counts or averages by group.

### Can I make a chart from a pivot table?

Yes. Click in the pivot table, then Insert › PivotChart.

### Does it work in Excel for Mac and on the web?

Yes, with the same areas and nearly the same menus.

### Does a pivot table change my data?

No. It only reads it; your original data stays as it is.
