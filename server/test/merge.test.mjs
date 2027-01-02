import assert from 'node:assert/strict';
import { test } from 'node:test';
import { mergeEdit } from '../../js/merge.js';

const base = { id: 'a', title: 'Dentist', date: '2027-01-04', start: 600, minutes: 30, done: false, cats: ['x', 'y'], steps: [{ id: 's1', t: 'one' }, { id: 's2', t: 'two' }], updatedAt: 10 };
const ed = (p, at) => ({ ...base, ...p, updatedAt: at });

test('an edit on the record as it was is applied whole, even one dated as old', () => {
  const after = { id: 'a', title: 'X', updatedAt: 1 };
  assert.deepEqual(mergeEdit(base, after, { ...base }), { rec: after, lost: false });
});
test('different fields changed on two devices both stay, whichever is newest', () => {
  for (const [a, b] of [[20, 30], [30, 20]]) {
    const { rec, lost } = mergeEdit(base, ed({ title: 'Dentist 2' }, a), ed({ minutes: 45 }, b));
    assert.equal(rec.title, 'Dentist 2'); assert.equal(rec.minutes, 45); assert.equal(rec.updatedAt, 31); assert.equal(lost, false);
  }
});
test('the same field: the newest wins, and the loss is reported', () => {
  assert.deepEqual((({ rec, lost }) => [rec.title, lost])(mergeEdit(base, ed({ title: 'new' }, 30), ed({ title: 'old' }, 20))), ['new', true]);
  assert.deepEqual((({ rec, lost }) => [rec.title, lost])(mergeEdit(base, ed({ title: 'old' }, 20), ed({ title: 'new' }, 30))), ['new', true]);
});
test('day and hour of a move never mix', () => {
  const { rec, lost } = mergeEdit(base, ed({ start: 700 }, 20), ed({ date: '2027-01-05' }, 30));
  assert.deepEqual([rec.date, rec.start, lost], ['2027-01-05', 600, true]);
});
test('lists: both additions stay, both removals hold', () => {
  const { rec, lost } = mergeEdit(base,
    ed({ cats: ['y', 'z'], steps: [{ id: 's1', t: 'one!' }, { id: 's2', t: 'two' }, { id: 's3', t: 'three' }] }, 20),
    ed({ cats: ['x', 'y', 'w'], steps: [{ id: 's1', t: 'one', done: true }] }, 30));
  assert.deepEqual(rec.cats.toSorted(), ['w', 'y', 'z']);
  assert.deepEqual(rec.steps, [{ id: 's1', t: 'one!', done: true }, { id: 's3', t: 'three' }]);
  assert.equal(lost, false);
});
test('a field taken away stays away', () => {
  const { place, ...without } = { ...base, place: 'Rome' }; void place;
  assert.equal('place' in mergeEdit({ ...base, place: 'Rome' }, { ...without, updatedAt: 20 }, { ...base, place: 'Rome', title: 'T', updatedAt: 30 }).rec, false);
});
test('deleted here, changed there: the newest', () => {
  const gone = { id: 'a', deleted: true, updatedAt: 20 };
  assert.equal(mergeEdit(base, gone, ed({ title: 'T' }, 30)).rec.title, 'T');
  assert.equal(mergeEdit(base, gone, ed({ title: 'T' }, 15)).rec.deleted, true);
  assert.equal(mergeEdit(gone, ed({}, 40), gone).rec.title, 'Dentist'); // brought back
});
