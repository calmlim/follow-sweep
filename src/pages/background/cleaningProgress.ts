import type { CleaningJob, CleaningOutcome } from '../../types/extension';

let openingDatabase: Promise<IDBDatabase> | undefined;

function openDatabase(): Promise<IDBDatabase> {
  openingDatabase ??= new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open('cleaning-progress', 1);
    request.onupgradeneeded = () => {
      request.result.createObjectStore('jobs', { keyPath: 'key' });
      request.result.createObjectStore('accounts');
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  }).catch(error => {
    openingDatabase = undefined;
    throw error;
  });
  return openingDatabase;
}

function read<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

async function write(writeRecords: (jobs: IDBObjectStore, accounts: IDBObjectStore) => void): Promise<void> {
  const db = await openDatabase();
  const transaction = db.transaction(['jobs', 'accounts'], 'readwrite');
  await new Promise<void>((resolve, reject) => {
    transaction.oncomplete = () => resolve();
    transaction.onabort = () => reject(transaction.error ?? new Error('Checkpoint write aborted'));
    try {
      writeRecords(transaction.objectStore('jobs'), transaction.objectStore('accounts'));
    } catch (error) {
      transaction.abort();
      reject(error);
    }
  });
}

function accountRange(jobId: string): IDBKeyRange {
  return IDBKeyRange.bound([jobId], [jobId, '\uffff']);
}

export async function getJob(key: string): Promise<CleaningJob | undefined> {
  const db = await openDatabase();
  return read(db.transaction('jobs').objectStore('jobs').get(key));
}

export async function getProcessedAccounts(jobId: string): Promise<string[]> {
  const db = await openDatabase();
  return read(db.transaction('accounts').objectStore('accounts').getAll(accountRange(jobId)));
}

export async function saveJob(job: CleaningJob, replacedJobId?: string): Promise<void> {
  await write((jobs, accounts) => {
    jobs.put(job);
    if (replacedJobId) accounts.delete(accountRange(replacedJobId));
  });
}

export async function saveAccount(job: CleaningJob, username: string, outcome: CleaningOutcome): Promise<void> {
  const normalized = username.toLowerCase();
  await write((jobs, accounts) => {
    const key = [job.id, normalized];
    const existing = accounts.get(key);
    existing.onsuccess = () => {
      if (existing.result) return;
      accounts.add(normalized, key);
      jobs.put({ ...job, [outcome]: job[outcome] + 1, lastUsername: username });
    };
  });
}
