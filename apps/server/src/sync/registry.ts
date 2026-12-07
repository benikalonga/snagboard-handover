import { snaggingCommands } from '../domain/snagging';
import type { CommandRegistry } from './engine';

export const registry: CommandRegistry = {
  ...snaggingCommands,
};
