# Diet Tracker

A simple web app to track food, exercise, weight and sleep, plan your meals from the foods you have, and see which vitamins and minerals you are missing.

**Live app:** https://venu-1998.github.io/diet-tracker/

## What it does

- **Home**: today's calories against the day's budget, protein, exercise and sleep; a weight goal with progress, pace, an expected date and milestones; the week at a glance; and cheap Indian foods to close today's protein gap and the week's vitamin gaps.
- **Log** (one page for the day, with a date picker):
  - **Food**: grouped foods (e.g. Idli → Plain/Rava with sambar or chutney, Paneer → Raw/Sautéed/Bhurji/Tikka/Butter masala). Pick how much and see the calories. Tap a logged item to change it.
  - **Food not in the list?** Search for it online. Results come from the Indian Nutrient Databank (bundled), Open Food Facts (packaged foods) and USDA. The app works out the calories, puts the food in the right section (Breakfast, Curries, Drinks…), and lets you change the serving before saving. USDA allows about 10 searches an hour on the shared key; add your own free key in Profile for more.
  - **Exercise**: walking (by minutes or steps), gym, yoga, cycling and more, with calories burned for your weight.
  - **Weight**: weigh-ins from your scale or another one, plus a travel mode that estimates your weight from your food log, waist measurements, and tips for weeks you can't weigh.
  - **Sleep**: bed and wake times and how rested you felt.
- **Cheat days**: mark any day as a cheat day. The extra calories are spread over the next 6 days as a slightly lower budget, never below 1,500 kcal (1,200 for women), so the week still balances.
- **Daily calorie limit**: set a maximum daily budget in Profile (default 1,800 kcal).
- **Meal planner**: tick the foods you have at home, then get a plan for today or tomorrow for *one meal + liquids* or *3 meals*. Change it by tapping a food, using − / + / ✕, or adding foods to any part of the day. Sliders set calories and protein.
- **Vitamins & minerals**: compares what you ate with daily targets for 15 nutrients and suggests foods to fix each gap, cheapest first (₹ / ₹₹ / ₹₹₹).
- **Profile**: height and gender are locked once set (you can unlock to change them). Calorie targets use the Mifflin–St Jeor formula and update as your weight changes.

## Privacy

All data is stored in your browser's local storage on your device. Nothing is sent to any server. Use **Profile → Export backup** to save a copy or move to another device.

## Running locally

It's a static site with no build step:

```bash
python3 -m http.server 8000
```

Then open http://localhost:8000.

## Notes

Nutrient values were checked in December 2026 against USDA FoodData Central, the Indian Food Composition Tables (IFCT 2017), the Indian Nutrient Databank (INDB 2024) and pack labels, and targets follow US NIH Dietary Reference Intakes. Treat the numbers as estimates. This is not medical advice.
