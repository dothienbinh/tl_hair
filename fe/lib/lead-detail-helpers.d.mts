export function websiteDomain(value?: string | null): string;
export function disabledContactReason(input?: { doNotContact?: boolean; canSell?: boolean; heldByOther?: boolean; holderLabel?: string }): string;
export function conversationActorLabel(actorType?: string, actorLabel?: string): string;
export function lostReasonOptions(noOutbound: boolean, configured?: string[]): string[];
