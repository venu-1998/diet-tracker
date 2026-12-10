// Activities and calories burned (MET method).
// Net calories = (MET − 1) × body weight (kg) × hours. The "− 1" removes what you'd burn
// sitting still anyway, which your daily calorie target already counts.

export const EXERCISES = [
  { id: 'walk', name: 'Walking', icon: '🚶', met: 3.5, steps: 100 },          // steps per minute
  { id: 'brisk', name: 'Brisk walking', icon: '🚶‍♂️', met: 4.3, steps: 115 },
  { id: 'run', name: 'Running / jogging', icon: '🏃', met: 8.0 },
  { id: 'cycle', name: 'Cycling', icon: '🚴', met: 6.8 },
  { id: 'gym', name: 'Gym / weights', icon: '🏋️', met: 5.0 },
  { id: 'yoga', name: 'Yoga / stretching', icon: '🧘', met: 2.5 },
  { id: 'swim', name: 'Swimming', icon: '🏊', met: 6.0 },
  { id: 'sport', name: 'Sports (cricket, badminton…)', icon: '🏸', met: 5.5 },
  { id: 'dance', name: 'Dancing / Zumba', icon: '💃', met: 5.5 },
  { id: 'stairs', name: 'Climbing stairs', icon: '🪜', met: 8.0 },
  { id: 'house', name: 'Housework / chores', icon: '🧹', met: 3.0 },
  { id: 'other', name: 'Other activity', icon: '⏱️', met: 4.0 },
];
export const EX_BY_ID = Object.fromEntries(EXERCISES.map(e => [e.id, e]));

export function burn(ex, minutes, kg) {
  return Math.max(0, (ex.met - 1) * kg * minutes / 60);
}
