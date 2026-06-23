// src/data/users.ts — mock dataset. 10k users in-memory.
// NOT editable by the agent (tests depend on the shape and volume).

export interface User {
  id: number;
  name: string;
  email: string;
  bio: string;
}

const FIRST_NAMES = [
  "John", "Jane", "Alice", "Bob", "Charlie", "Diana", "Eve", "Frank",
  "Grace", "Hank", "Ivy", "Jack", "Karen", "Leo", "Mia", "Nora",
  "Oscar", "Pia", "Quinn", "Ruth", "Sam", "Tina", "Uma", "Vera",
];
const LAST_NAMES = [
  "Doe", "Smith", "Johnson", "Lee", "Garcia", "Brown", "Davis", "Miller",
  "Wilson", "Moore", "Taylor", "Anderson", "Thomas", "Jackson", "White",
];

function makeBio(id: number): string {
  // Variable-length bios so serialization has weight.
  const tags = ["legacy", "modern", "senior", "junior", "staff", "principal"];
  const t1 = tags[id % tags.length];
  const t2 = tags[(id * 7) % tags.length];
  return `Engineer with focus on ${t1} systems and ${t2} architecture. Likes distributed things.`;
}

function makeUsers(n: number): User[] {
  const out: User[] = new Array(n);
  for (let i = 0; i < n; i++) {
    const fn = FIRST_NAMES[i % FIRST_NAMES.length];
    const ln = LAST_NAMES[(i * 3) % LAST_NAMES.length];
    out[i] = {
      id: i + 1,
      name: `${fn} ${ln}`,
      email: `${fn.toLowerCase()}.${ln.toLowerCase()}${i}@example.com`,
      bio: makeBio(i),
    };
  }
  return out;
}

export const users: User[] = makeUsers(10_000);
