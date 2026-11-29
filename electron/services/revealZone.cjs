/**
 * "Normal" island mode: the island stays hidden and appears only when the mouse comes
 * near the notch area (top centre of the screen). Pure function so it is easy to test;
 * main.cjs polls the cursor and calls it.
 */
const HOT_HALF_WIDTH = 170; // px each side of the notch centre that count as "near the notch"
const HOT_DEPTH = 26; // px from the top edge
const STAY_MARGIN = 36; // px around the visible notch that keep it open
const HIDE_DELAY_MS = 600; // grace period after leaving, so small wobbles do not flicker

function inRect(p, r) {
  return p.x >= r.x && p.x <= r.x + r.width && p.y >= r.y && p.y <= r.y + r.height;
}

/**
 * @param {{cursor:{x:number,y:number}, bounds:{x:number,y:number,width:number,height:number},
 *          shape?:{x:number,y:number,width:number,height:number}|null, revealed:boolean,
 *          lastInsideAt:number, now:number}} s
 * @returns {{revealed:boolean, lastInsideAt:number}}
 */
function nextReveal({ cursor, bounds, shape, revealed, lastInsideAt, now }) {
  const centreX = bounds.x + bounds.width / 2;
  const hot = { x: centreX - HOT_HALF_WIDTH, y: bounds.y, width: HOT_HALF_WIDTH * 2, height: HOT_DEPTH };
  let inside = inRect(cursor, hot);
  if (!inside && revealed && shape && shape.width > 1) {
    inside = inRect(cursor, {
      x: bounds.x + shape.x - STAY_MARGIN,
      y: bounds.y,
      width: shape.width + STAY_MARGIN * 2,
      height: shape.height + STAY_MARGIN,
    });
  }
  if (inside) return { revealed: true, lastInsideAt: now };
  if (revealed && now - lastInsideAt <= HIDE_DELAY_MS) return { revealed: true, lastInsideAt };
  return { revealed: false, lastInsideAt };
}

module.exports = { nextReveal, HOT_HALF_WIDTH, HOT_DEPTH, STAY_MARGIN, HIDE_DELAY_MS };
