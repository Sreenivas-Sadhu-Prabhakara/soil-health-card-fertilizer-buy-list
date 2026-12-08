# Soil Health Card to fertilizer buy-list

A free, single-page tool that turns the **N, P₂O₅ and K₂O recommendation on a Soil Health
Card** (kg per hectare or per acre) into **how many bags of fertilizer to buy** for your
plot. It works from the grades your dealer actually has in stock and gives substitution
options. Part of the **Open MSME** family of free tools for micro and small businesses in
India and the Philippines.

Live: <https://sreenivas-sadhu-prabhakara.github.io/soil-health-card-fertilizer-buy-list/>

## What it does

1. Enter the card's nutrient doses (N, P₂O₅, K₂O), whether the card is per hectare or per
   acre, and your plot size in acre, hectare, guntha (1/40 acre), cent (1/100 acre) or m².
2. Tick the fertilizers the dealer has in stock. Set the bag size and, if you like, the
   price per bag. You can add any other grade (for example 19-19-19).
3. The tool builds one buy-list per complex grade in stock (DAP, 10-26-26, 12-32-16,
   20-20-0-13 …) plus a straight-fertilizer list:
   - the complex is used up to the most it can supply **without going over any nutrient**
     on the card;
   - straight fertilizers then top up the rest: **SSP** for P₂O₅, **MOP/SOP** for K₂O,
     and **urea / ammonium sulphate / CAN** for N, in that order. The N in DAP and
     complexes is counted, so you buy less urea;
   - if no straight P fertilizer is in stock, the grade with the most P₂O₅ covers the
     gap. Any unavoidable extra N or K₂O is shown.
4. Each option shows kg needed, **whole bags to buy** (rounded up), the loose-kg split,
   cost (integer paise × whole bags), a nutrient check against the card, and any
   shortfall or excess. Options that meet the whole card come first. After that the
   cheapest comes first (when priced), then the one with the fewest bags.
5. Copy the list as text to send to the dealer, or print it. Your stock list and prices
   are saved in your browser only. Nothing is sent anywhere.

**Worked example:** a card says 120 : 60 : 40 kg/ha and the plot is 1 acre. Straights
give SSP 375 kg/ha, MOP 66.7 kg/ha and urea 260.9 kg/ha. For 1 acre that is 151.8 kg SSP
(4 × 50 kg), 27 kg MOP (1 × 50 kg) and 105.6 kg urea (3 × 45 kg). With 10-26-26 the
complex is limited by K₂O to 153.8 kg/ha, so SSP only covers the other 20 kg of P₂O₅ and
no MOP is needed.

## Who it's for

Farmers holding a Soil Health Card, and the input dealers and extension staff who advise
them on what to buy.

## Named rules it implements

| Rule / source | What the tool uses from it |
|---|---|
| Soil Health Card scheme (Government of India, Dept. of Agriculture & Farmers Welfare) | The card's crop-wise N, P₂O₅, K₂O recommendation is the input. The tool does not produce or change the recommendation. |
| Fertilizer (Control) Order, 1985 (FCO): specified grades | Nominal nutrient contents of the built-in grades: urea 46 % N, ammonium sulphate 20.6 % N, CAN 25 % N, SSP 16 % P₂O₅, MOP 60 % K₂O, SOP 50 % K₂O, DAP 18-46-0, MAP 11-52-0, NPK 10-26-26, 12-32-16, 14-35-14, 15-15-15, 17-17-17, 20-20-0-13, 28-28-0. Always go by the grade on the bag. Other grades can be added. |
| Nutrient-to-product conversion | product kg = nutrient kg ÷ (grade % ÷ 100), scaled by plot area in hectares (1 acre = 0.40468564224 ha). |

Bag sizes (45 kg urea, 50 kg others) are editable defaults: check the bag. Prices are left
blank because MRPs change. Enter the dealer's current price.

## Install and run

A static page with no build step, no dependencies and no network calls:

```sh
python3 -m http.server 8146   # then open http://localhost:8146/
```

Tests (Node 18+), covering the core conversion, planning, bag rounding and paise maths:

```sh
node --test
```

The logic lives in `assets/shc.js` (pure functions, also loaded by node). `assets/app.js`
is the DOM glue.

## Scope and accuracy

- It is a **buying aid, not agronomic advice**. It does not test soil, pick doses, or
  decide split application, timing or method. Follow the card and your agriculture
  officer or KVK.
- It handles **N, P₂O₅ and K₂O only**. Secondary nutrients (S, Ca, Mg) and micronutrients
  (Zn, B …) are not counted, even when a grade such as SSP or 20-20-0-13 contains sulphur.
  Buy those as the card says.
- Cards that list **fertilizer quantities** instead of nutrient doses are not converted
  back. Enter the nutrient figures.
- **Bigha** and other units that vary by state are not offered. Convert to acre or
  hectare first.
- The planner uses one complex grade per option plus straights. It does not search every
  mix of two or more complexes, so a cheaper multi-complex blend may exist.
- Grades are nominal. Real bag contents, bag sizes, MRPs and subsidies come from the
  label and the dealer.

MIT licensed.
