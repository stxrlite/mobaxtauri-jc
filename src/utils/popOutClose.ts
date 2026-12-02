export type PopOutCloseChoice = 'dock' | 'disconnect' | 'stay';

export interface PopOutCloseLabels {
  yes: string;
  no: string;
  cancel: string;
}

/**
 * Reads the answer to closing a connected pop-out window: the first button
 * docks the session back into the main window and the second disconnects
 * it. Platforms report custom buttons either by label or as Yes and No, so
 * both are accepted; anything else, such as dismissing the dialog, keeps
 * the window open.
 */
export const popOutCloseChoice = (result: string, labels: PopOutCloseLabels): PopOutCloseChoice => {
  if (result === labels.yes || result === 'Yes') return 'dock';
  if (result === labels.no || result === 'No') return 'disconnect';
  return 'stay';
};
