import * as vscode from 'vscode';
import { API_KEY_SECRET_KEY } from '../config/settings';

export class SecretStore {
  constructor(private readonly secretStorage: vscode.SecretStorage) {}

  async getApiKey(): Promise<string | undefined> {
    return this.secretStorage.get(API_KEY_SECRET_KEY);
  }

  async setApiKey(value: string): Promise<void> {
    await this.secretStorage.store(API_KEY_SECRET_KEY, value.trim());
  }

  async clearApiKey(): Promise<void> {
    await this.secretStorage.delete(API_KEY_SECRET_KEY);
  }
}
