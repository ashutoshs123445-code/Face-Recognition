import { describe, expect, it } from 'vitest';
import fs from 'fs';
import path from 'path';

const rulesPath = path.resolve(process.cwd(), 'firestore.rules');
const blueprintPath = path.resolve(process.cwd(), 'firebase-blueprint.json');
const securitySpecPath = path.resolve(process.cwd(), 'security_spec.md');

const rulesText = fs.readFileSync(rulesPath, 'utf8');
const blueprint = JSON.parse(fs.readFileSync(blueprintPath, 'utf8')) as {
  entities: Record<string, { required?: string[]; properties: Record<string, unknown> }>;
  firestore: Record<string, { schema: { $ref: string } }>;
};

describe('Firestore Security Rules & Dirty Dozen Invariants', () => {
  it('starts with global default-deny catch-all rule', () => {
    expect(rulesText).toMatch(/rules_version\s*=\s*'2';/);
    expect(rulesText).toMatch(/match \/\{document=\*\*\} \{\s*allow read, write: if false;\s*\}/);
  });

  it('covers every collection declared in firebase-blueprint.json', () => {
    const collectionPaths = Object.keys(blueprint.firestore);
    expect(collectionPaths.length).toBeGreaterThanOrEqual(9);
    for (const p of collectionPaths) {
      const colName = p.split('/')[1];
      expect(rulesText).toContain(`match /${colName}/{`);
    }
  });

  it('documents security specification & Dirty Dozen threat model', () => {
    expect(fs.existsSync(securitySpecPath)).toBe(true);
    const spec = fs.readFileSync(securitySpecPath, 'utf8');
    expect(spec).toContain('Dirty Dozen');
  });

  it('Dirty Dozen #1 & #2: blocks role/status privilege escalation on /users/{uid}', () => {
    // On create, role must be omitted or 'user' and status must be omitted or 'active'
    expect(rulesText).toContain("(!('role' in incoming()) || incoming().role == 'user')");
    expect(rulesText).toContain("(!('status' in incoming()) || incoming().status == 'active')");
    // Standard owner updates cannot touch role or status
    const userMatchBlock = rulesText.slice(
      rulesText.indexOf('match /users/{uid}'),
      rulesText.indexOf('match /admins/{uid}'),
    );
    expect(userMatchBlock).toContain('affectedKeys().hasOnly([');
    expect(userMatchBlock).not.toMatch(/affectedKeys\(\)\.hasOnly\(\[[^\]]*'role'/);
  });

  it('Dirty Dozen #3: blocks unverified email accounts from verified rules and super_admin email match', () => {
    expect(rulesText).toContain('request.auth.token.email_verified == true');
    expect(rulesText).toContain(
      "(request.auth.token.email_verified == true && request.auth.token.email == 'ashutoshs123445@gmail.com')",
    );
  });

  it('Dirty Dozen #4 & #5: isolates /people/{personId} PII/biometrics and mandates informed consent', () => {
    const peopleBlock = rulesText.slice(
      rulesText.indexOf('match /people/{personId}'),
      rulesText.indexOf('match /attendance/{recordId}'),
    );
    expect(peopleBlock).toContain('allow get: if isValidId(personId) && (isOwner(personId) || isOperator())');
    expect(peopleBlock).toContain('allow list: if isOperator() || (isVerified() && resource.data.userUid == request.auth.uid)');
    expect(rulesText).toContain('data.consentGranted == true');
  });

  it('Dirty Dozen #6: prevents shadow fields with keys().hasOnly(...) on all entities', () => {
    expect(rulesText).toContain('function isValidUser(data)');
    expect(rulesText).toContain('function isValidPerson(data)');
    expect(rulesText).toContain('function isValidAttendance(data)');
    expect(rulesText).toContain('function isValidAuditLog(data)');
    expect(rulesText.match(/data\.keys\(\)\.hasOnly\(/g)?.length).toBeGreaterThanOrEqual(4);
  });

  it('Dirty Dozen #7: enforces strict document ID path hardening', () => {
    expect(rulesText).toContain("id.matches('^[a-zA-Z0-9_\\\\-]+$')");
    expect(rulesText).toContain('id.size() <= 128');
  });

  it('Dirty Dozen #8, #9 & #10: enforces immutable append-only audit logs with actorUid and request.time', () => {
    const auditBlock = rulesText.slice(
      rulesText.indexOf('match /audit_logs/{logId}'),
      rulesText.indexOf('match /system_settings/{docId}'),
    );
    expect(auditBlock).toContain('allow update, delete: if false');
    expect(rulesText).toContain('data.actorUid == request.auth.uid');
    expect(rulesText).toContain('data.timestamp == request.time');
    expect(rulesText).toContain('data.updatedAt == request.time');
  });

  it('Dirty Dozen #11 & #12: restricts attendance writes to operators and settings/admins to admins', () => {
    const attBlock = rulesText.slice(
      rulesText.indexOf('match /attendance/{recordId}'),
      rulesText.indexOf('match /recognitionHistory/{docId}'),
    );
    expect(attBlock).toContain('allow create: if isValidId(recordId) && isOperator() && isValidAttendance(incoming())');

    const adminsBlock = rulesText.slice(
      rulesText.indexOf('match /admins/{uid}'),
      rulesText.indexOf('match /people/{personId}'),
    );
    expect(adminsBlock).toContain('allow create, update: if isValidId(uid) && isSuperAdmin()');

    const settingsBlock = rulesText.slice(rulesText.indexOf('match /system_settings/{docId}'));
    expect(settingsBlock).toContain('allow create, update: if isValidId(docId) && isAdmin()');
  });
});
