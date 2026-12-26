import { describe, it, expect } from 'vitest';
import {
  cosineSimilarity,
  euclideanDistance,
  extractPersonDescriptors,
  matchDescriptorAgainstPeople,
} from '../src/services/faceEngine';
import type { PersonRecord } from '../src/types';

function makeVec(base: number, offset = 0): number[] {
  const arr = new Array(128).fill(0);
  arr[0] = base;
  arr[1] = offset;
  return arr;
}

describe('Biometric Face Matching Engine', () => {
  it('computes Euclidean distance and cosine similarity accurately', () => {
    const a = [1, 0, 0];
    const b = [1, 0, 0];
    const c = [0, 1, 0];
    expect(euclideanDistance(a, b)).toBe(0);
    expect(cosineSimilarity(a, b)).toBeCloseTo(1, 5);
    expect(cosineSimilarity(a, c)).toBeCloseTo(0, 5);
  });

  it('extracts both legacy single-descriptor and multi-sample descriptor maps', () => {
    const legacy: PersonRecord = {
      uid: 'p1',
      name: 'Legacy User',
      idNumber: 'L1',
      course: '',
      college: '',
      phone: '',
      address: '',
      descriptor: makeVec(0.5),
    };
    const modern: PersonRecord = {
      uid: 'p2',
      name: 'Modern User',
      idNumber: 'M1',
      course: '',
      college: '',
      phone: '',
      address: '',
      descriptors: {
        sample1: makeVec(0.6),
        sample2: makeVec(0.61),
        sample3: makeVec(0.59),
      },
    };

    expect(extractPersonDescriptors(legacy)).toHaveLength(1);
    expect(extractPersonDescriptors(modern)).toHaveLength(3);
  });

  it('rejects unknown faces above the calibrated distance threshold', () => {
    const enrolled: PersonRecord[] = [
      {
        uid: 'u1',
        name: 'Alice',
        idNumber: 'A01',
        course: 'CS',
        college: 'Tech',
        phone: '',
        address: '',
        descriptors: { sample1: makeVec(1, 0), sample2: makeVec(1, 0.01), sample3: makeVec(1, -0.01) },
      },
    ];

    const unknownProbe = makeVec(0.2, 0.8);
    const result = matchDescriptorAgainstPeople(unknownProbe, enrolled, 0.46, 0.04);
    expect(result.matched).toBe(false);
    expect(result.reason).toBe('below_threshold');
  });

  it('rejects ambiguous matches when two people fall within the ambiguity margin', () => {
    const enrolled: PersonRecord[] = [
      {
        uid: 'u1',
        name: 'Twin A',
        idNumber: 'T1',
        course: 'CS',
        college: 'Tech',
        phone: '',
        address: '',
        descriptors: { sample1: makeVec(1, 0.05) },
      },
      {
        uid: 'u2',
        name: 'Twin B',
        idNumber: 'T2',
        course: 'CS',
        college: 'Tech',
        phone: '',
        address: '',
        descriptors: { sample1: makeVec(1, 0.07) },
      },
    ];

    const probe = makeVec(1, 0.055);
    const result = matchDescriptorAgainstPeople(probe, enrolled, 0.46, 0.04);
    expect(result.matched).toBe(false);
    expect(result.reason).toBe('ambiguous');
  });

  it('verifies a confident single match and skips deactivated profiles', () => {
    const enrolled: PersonRecord[] = [
      {
        uid: 'u1',
        name: 'Deactivated User',
        idNumber: 'D1',
        course: 'CS',
        college: 'Tech',
        phone: '',
        address: '',
        active: false,
        descriptors: { sample1: makeVec(1, 0) },
      },
      {
        uid: 'u2',
        name: 'Active User',
        idNumber: 'A2',
        course: 'CS',
        college: 'Tech',
        phone: '',
        address: '',
        active: true,
        descriptors: { sample1: makeVec(1, 0.02), sample2: makeVec(1, 0.01), sample3: makeVec(1, 0.03) },
      },
    ];

    const probe = makeVec(1, 0.02);
    const result = matchDescriptorAgainstPeople(probe, enrolled, 0.46, 0.04);
    expect(result.matched).toBe(true);
    expect(result.person?.uid).toBe('u2');
    expect(result.reason).toBe('verified');
  });
});
