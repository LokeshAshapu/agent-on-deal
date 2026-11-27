export declare function findRepoRoot(startDir?: string): string | null;

export declare function loadRootEnv(options?: {
  appDir?: string;
  override?: boolean;
  force?: boolean;
}): string[];
