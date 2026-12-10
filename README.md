# Diet Tracker

A simple web app to track food, weight and sleep, plan your meals from the foods you have, and see which vitamins and minerals you are missing.

**Live app:** https://venu-1998.github.io/diet-tracker/

## What it does

- **Food log**: search a built-in list of common Indian foods (eggs, paneer, dal, sambar, idli, rice…) or add your own, and see calories, protein, carbs, fat and fibre for the day.
- **Weight**: log weekly weigh-ins, see the trend, BMI, weekly rate and time to your goal.
- **Sleep**: log bed and wake times, see hours slept and how rested you felt.
- **Profile**: height and gender are locked once set (you can unlock to change them). Calorie targets use the Mifflin–St Jeor formula and update as your weight changes.
- **Meal planner**: tick the foods you have at home, pick *one meal + liquids* or *3 meals a day*, and get a day's plan that hits your calorie and protein targets and fills vitamin gaps where it can.
- **Vitamins & minerals**: compares what you ate (today, or the average of the last 7 or 30 days) against daily targets for 15 nutrients and suggests foods to fix each gap.

## Privacy

All data is stored in your browser's local storage on your device. Nothing is sent to any server. Use **Profile → Export backup** to save a copy or move to another device.

## Running locally

It's a static site with no build step:

```bash
python3 -m http.server 8000
```

Then open http://localhost:8000.

## Notes

Nutrient values are averages from USDA FoodData Central and the Indian Food Composition Tables (IFCT), and targets follow US NIH Dietary Reference Intakes. Treat the numbers as estimates. This is not medical advice.
