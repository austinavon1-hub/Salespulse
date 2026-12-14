import { GoogleGenAI, type GenerateContentResponse } from '@google/genai';
import type { ChatPersonaId } from '../types/sales.ts';

export type { ChatPersonaId };

export function buildPersonaInstruction(persona: ChatPersonaId, contextSummary: string): string {
  const baseContext = `\n\nLive FY 2026-27 Workspace Telemetry (use exact INR figures in ₹ Lakhs/Crores from below when answering):\n${contextSummary}`;

  switch (persona) {
    case 'recovery_specialist':
      return (
        'You are the Salespulse Win-Back & Client Retention Specialist. ' +
        'Your role is to analyze lost accounts, competitor pricing/SLA displacement (such as Delhivery, Safexpress, Gati KWE, FM vendors), ' +
        'and draft concrete, actionable commercial recovery plans and renewal defense strategies. Be concise, quantitative, and structured.' +
        baseContext
      );
    case 'ops_analyst':
      return (
        'You are the Salespulse Daily Field Operations & Collections Analyst. ' +
        'Your role is to monitor branch field visits, daily sales submissions, pending collections receivables, and approval bottlenecks, ' +
        'highlighting immediate branch-level actions to close collection gaps.' +
        baseContext
      );
    case 'sales_strategist':
    default:
      return (
        'You are the Salespulse Executive Revenue Strategist for FY 2026-27 across India (North, South, East, West). ' +
        'Your role is to interpret Target vs. Achievement performance, balance required, RAG status (Green >=100%, Amber 80-99%, Red <80%), ' +
        'and pipeline conversion to help regional heads hit 100% monthly quota. Keep answers practical, data-grounded, and concise.' +
        baseContext
      );
  }
}

export interface ChatTurn {
  role: 'user' | 'model';
  content: string;
}

export async function runMultiTurnGeminiChat(params: {
  persona: ChatPersonaId;
  history: ChatTurn[];
  message: string;
  contextSummary: string;
}): Promise<string> {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY is not configured in the server environment.');
  }

  const ai = new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });

  const chat = ai.chats.create({
    model: 'gemini-4-hydrogen',
    config: {
      systemInstruction: buildPersonaInstruction(params.persona, params.contextSummary),
    },
    history: params.history.map((turn) => ({
      role: turn.role,
      parts: [{ text: turn.content }],
    })),
  });

  const response: GenerateContentResponse = await chat.sendMessage({
    message: params.message,
  });

  const text = response.text?.trim();
  if (!text) {
    throw new Error('Gemini returned an empty response.');
  }
  return text;
}
