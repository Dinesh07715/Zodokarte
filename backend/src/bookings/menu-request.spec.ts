import { describe, expect, it } from 'vitest';
import { changedDishes, strayChange, wishesText } from './menu-request.js';

const dish = (dishName: string) => ({ dishId: dishName, dishName, categoryName: 'Course' });
const dishes = ['Rice', 'Curry', 'Chutney'].map(dish);

describe('menu changes', () => {
  it('leave out and replace dishes in their place, and touch no others', () => {
    const changed = changedDishes(dishes, [{ dish: 'Rice', replacement: null }, { dish: 'Curry', replacement: 'Dal' }]);
    expect(changed).toEqual([{ dishId: null, dishName: 'Dal', categoryName: 'Course', sortOrder: 1 }, { ...dish('Chutney'), sortOrder: 2 }]);
    expect(changedDishes(dishes, []).map((d) => d.dishName)).toEqual(['Rice', 'Curry', 'Chutney']);
  });

  it('must name dishes of the package, each once', () => {
    expect(strayChange(dishes, [{ dish: 'Rice', replacement: null }])).toBeUndefined();
    expect(strayChange(dishes, [{ dish: 'Pizza', replacement: null }])?.dish).toBe('Pizza');
    expect(strayChange(dishes, [{ dish: 'Rice', replacement: null }, { dish: 'Rice', replacement: 'Dal' }])).toEqual({ dish: 'Rice', replacement: 'Dal' });
  });

  it('are said in one line', () => {
    expect(wishesText({ changes: [{ dish: 'Rice', replacement: null }, { dish: 'Curry', replacement: 'Dal' }], requirements: 'No garlic' })).toBe('without Rice; Dal instead of Curry; No garlic');
  });
});
