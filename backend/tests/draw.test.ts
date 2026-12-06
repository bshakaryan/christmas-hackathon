import test from 'node:test';
import assert from 'node:assert/strict';
import { runSecretSantaDraw } from '../src/draw.js';

function assertValidBijection(
  participants: string[],
  assignments: Array<{ giverId: string; receiverId: string }>,
  exclusions: Array<{ userAId: string; userBId: string; bidirectional?: boolean }> = [],
) {
  assert.equal(assignments.length, participants.length);

  const givers = new Set(assignments.map((a) => a.giverId));
  const receivers = new Set(assignments.map((a) => a.receiverId));
  assert.equal(givers.size, participants.length, 'Every participant must give once');
  assert.equal(receivers.size, participants.length, 'Every participant must receive once');

  for (const p of participants) {
    assert.ok(givers.has(p), `Missing giver ${p}`);
    assert.ok(receivers.has(p), `Missing receiver ${p}`);
  }

  const byGiver = new Map(assignments.map((a) => [a.giverId, a.receiverId]));

  for (const { giverId, receiverId } of assignments) {
    assert.notEqual(giverId, receiverId, 'No one can gift themselves');
    assert.notEqual(
      byGiver.get(receiverId),
      giverId,
      `Mutual 2-cycle forbidden: ${giverId} <-> ${receiverId}`,
    );
    for (const ex of exclusions) {
      if (ex.userAId === giverId && ex.userBId === receiverId) {
        assert.fail(`Exclusion violated: ${giverId} -> ${receiverId}`);
      }
      if (ex.bidirectional !== false && ex.userBId === giverId && ex.userAId === receiverId) {
        assert.fail(`Bidirectional exclusion violated: ${giverId} -> ${receiverId}`);
      }
    }
  }
}

test('fails with clear message when fewer than 3 participants', () => {
  const res1 = runSecretSantaDraw(['a']);
  assert.equal(res1.ok, false);
  if (!res1.ok) {
    assert.equal(res1.code, 'TOO_FEW_PARTICIPANTS');
    assert.ok(res1.error.includes('3'));
  }

  const res2 = runSecretSantaDraw(['a', 'b']);
  assert.equal(res2.ok, false);
  if (!res2.ok) {
    assert.equal(res2.code, 'TOO_FEW_PARTICIPANTS');
  }
});

test('draws valid derangement for 3 to 6 participants without exclusions', () => {
  for (const count of [3, 4, 5, 6]) {
    const participants = Array.from({ length: count }, (_, i) => `u${i + 1}`);
    const res = runSecretSantaDraw(participants);
    assert.equal(res.ok, true);
    if (res.ok) {
      assertValidBijection(participants, res.assignments);
    }
  }
});

test('respects couple/family bidirectional exclusions on 4 and 6 participants', () => {
  const participants = ['alice', 'bob', 'carol', 'dave', 'eve', 'frank'];
  const exclusions = [
    { userAId: 'alice', userBId: 'bob' },
    { userAId: 'carol', userBId: 'dave' },
    { userAId: 'eve', userBId: 'frank' },
  ];

  for (let run = 0; run < 20; run++) {
    const res = runSecretSantaDraw(participants, exclusions);
    assert.equal(res.ok, true);
    if (res.ok) {
      assertValidBijection(participants, res.assignments, exclusions);
    }
  }
});

test('handles 4 participants with 2 couples (forced valid matching)', () => {
  const participants = ['a1', 'a2', 'b1', 'b2'];
  const exclusions = [
    { userAId: 'a1', userBId: 'a2' },
    { userAId: 'b1', userBId: 'b2' },
  ];

  const res = runSecretSantaDraw(participants, exclusions);
  assert.equal(res.ok, true);
  if (res.ok) {
    assertValidBijection(participants, res.assignments, exclusions);
  }
});

test('detects impossible exclusion graph on 3 participants with 1 pair excluded', () => {
  // With 3 people A, B, C: if A and B cannot gift each other,
  // A must gift C, and B must also gift C -> collision!
  const participants = ['A', 'B', 'C'];
  const exclusions = [{ userAId: 'A', userBId: 'B' }];
  const res = runSecretSantaDraw(participants, exclusions);
  assert.equal(res.ok, false);
  if (!res.ok) {
    assert.equal(res.code, 'IMPOSSIBLE_DRAW');
    assert.ok(res.error.length > 10);
  }
});

test('detects impossible Hall-condition exclusions in larger group', () => {
  // A, B, C can only gift D (since A,B,C mutually exclude each other and E)
  // Actually simpler: A excludes B, C, D -> A can only gift E.
  // B excludes A, C, D -> B can only gift E -> impossible!
  const participants = ['A', 'B', 'C', 'D', 'E'];
  const exclusions = [
    { userAId: 'A', userBId: 'B' },
    { userAId: 'A', userBId: 'C' },
    { userAId: 'A', userBId: 'D' },
    { userAId: 'B', userBId: 'C' },
    { userAId: 'B', userBId: 'D' },
  ];
  const res = runSecretSantaDraw(participants, exclusions);
  assert.equal(res.ok, false);
  if (!res.ok) {
    assert.equal(res.code, 'IMPOSSIBLE_DRAW');
  }
});

test('supports unidirectional exclusion', () => {
  const participants = ['A', 'B', 'C'];
  // A cannot gift B, B CAN gift A -> unique cycle: A -> C -> B -> A
  const exclusions = [{ userAId: 'A', userBId: 'B', bidirectional: false }];
  const res = runSecretSantaDraw(participants, exclusions);
  assert.equal(res.ok, true);
  if (res.ok) {
    assertValidBijection(participants, res.assignments, exclusions);
    const map = new Map(res.assignments.map((a) => [a.giverId, a.receiverId]));
    assert.equal(map.get('A'), 'C');
    assert.equal(map.get('C'), 'B');
    assert.equal(map.get('B'), 'A');
  }
});

test('never produces mutual 2-cycles on repeated 4- and 5-participant draws', () => {
  for (const count of [4, 5]) {
    const participants = Array.from({ length: count }, (_, i) => `p${i + 1}`);
    for (let run = 0; run < 50; run++) {
      const res = runSecretSantaDraw(participants);
      assert.equal(res.ok, true);
      if (res.ok) {
        assertValidBijection(participants, res.assignments);
      }
    }
  }
});

test('detects impossible draw when exclusions force mutual 2-cycles', () => {
  const participants = ['A', 'B', 'C', 'D'];
  const exclusions = [
    { userAId: 'A', userBId: 'C' },
    { userAId: 'A', userBId: 'D' },
    { userAId: 'B', userBId: 'C' },
    { userAId: 'B', userBId: 'D' },
  ];
  const res = runSecretSantaDraw(participants, exclusions);
  assert.equal(res.ok, false);
  if (!res.ok) {
    assert.equal(res.code, 'IMPOSSIBLE_DRAW');
  }
});

test('handles corporate-scale group of 60 participants cleanly', () => {
  const participants = Array.from({ length: 60 }, (_, i) => `corp_${i}`);
  const exclusions = Array.from({ length: 15 }, (_, i) => ({
    userAId: `corp_${i * 2}`,
    userBId: `corp_${i * 2 + 1}`,
  }));
  const res = runSecretSantaDraw(participants, exclusions);
  assert.equal(res.ok, true);
  if (res.ok) {
    assertValidBijection(participants, res.assignments, exclusions);
  }
});
