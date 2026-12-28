-- All dashboard conversions in one place. Monetary fields in INR crore.
WITH normalized AS (
  SELECT company, industry, line, source, note,
    CASE unit WHEN 'million' THEN 0.1 WHEN 'crore' THEN 1.0 END AS factor,
    revenue,expenses,finance,cost,old_revenue,old_expenses,old_finance,old_cost
  FROM filings
), comparable AS (
  SELECT company,industry,line,source,note,
    factor * revenue AS sales, factor * old_revenue AS prev_sales,
    factor * cost AS driver, factor * old_cost AS prev_driver,
    factor * (expenses - finance - cost) AS rest,
    factor * (old_expenses - old_finance - old_cost) AS prev_rest
  FROM normalized
), metrics AS (
  SELECT *, sales-driver-rest AS profit,prev_sales-prev_driver-prev_rest AS prev_profit,
   100*(sales/prev_sales-1) AS growth,
   100*(1-(driver+rest)/sales) AS margin,
   100*(1-(prev_driver+prev_rest)/prev_sales) AS prev_margin,
   100*(prev_driver/prev_sales-driver/sales) AS selected_pp,
   100*(prev_rest/prev_sales-rest/sales) AS remaining_pp
   FROM comparable
)
SELECT *,margin-prev_margin AS change_pp,
       (sales-prev_sales)*prev_margin/100 AS sales_effect,
       sales*selected_pp/100 AS selected_effect,
       sales*remaining_pp/100 AS remaining_effect
FROM metrics ORDER BY change_pp, company;
