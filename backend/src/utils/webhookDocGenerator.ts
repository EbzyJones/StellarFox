/**
 * Generate webhook and WebSocket documentation
 */

export interface WebhookEvent {
  name: string;
  description: string;
  triggers: string[];
  schema: Record<string, any>;
  example: Record<string, any>;
  retryPolicy?: {
    maxRetries: number;
    backoffMs: number;
    timeout: number;
  };
}

export interface WebSocketMessage {
  type: string;
  description: string;
  schema: Record<string, any>;
  example: Record<string, any>;
}

export interface WebSocketSubscription {
  channel: string;
  description: string;
  messages: WebSocketMessage[];
  example: string;
}

/**
 * Webhook events catalog
 */
export const WEBHOOK_EVENTS: Record<string, WebhookEvent> = {
  'market.created': {
    name: 'Market Created',
    description: 'Fired when a new market is created',
    triggers: [
      'Admin creates a market via /api/admin/markets',
      'Market is auto-created from external event',
    ],
    schema: {
      type: 'object',
      properties: {
        event: { type: 'string', example: 'market.created' },
        timestamp: { type: 'string', format: 'date-time' },
        data: {
          type: 'object',
          properties: {
            id: { type: 'integer' },
            market_id: { type: 'string' },
            contract_address: { type: 'string' },
            match_id: { type: 'string' },
            fighter_a: { type: 'string' },
            fighter_b: { type: 'string' },
            category: { type: 'string', enum: ['BOXING', 'MMA', 'KICKBOXING', 'OTHER'] },
            scheduled_at: { type: 'string', format: 'date-time' },
            status: { type: 'string' },
          },
        },
      },
    },
    example: {
      event: 'market.created',
      timestamp: '2024-01-15T10:30:00Z',
      data: {
        id: 1,
        market_id: 'mkt_abc123',
        contract_address: '0x123...',
        match_id: 'match_001',
        fighter_a: 'Fighter A',
        fighter_b: 'Fighter B',
        category: 'BOXING',
        scheduled_at: '2024-01-20T12:00:00Z',
        status: 'OPEN',
      },
    },
    retryPolicy: {
      maxRetries: 5,
      backoffMs: 1000,
      timeout: 30000,
    },
  },

  'bet.placed': {
    name: 'Bet Placed',
    description: 'Fired when a user places a new bet',
    triggers: [
      'User places a bet via /api/bets',
      'Bet is placed programmatically',
    ],
    schema: {
      type: 'object',
      properties: {
        event: { type: 'string', example: 'bet.placed' },
        timestamp: { type: 'string', format: 'date-time' },
        data: {
          type: 'object',
          properties: {
            id: { type: 'integer' },
            user_id: { type: 'string' },
            market_id: { type: 'integer' },
            outcome: { type: 'string' },
            amount: { type: 'number' },
            odds: { type: 'number' },
            status: { type: 'string' },
            created_at: { type: 'string', format: 'date-time' },
          },
        },
      },
    },
    example: {
      event: 'bet.placed',
      timestamp: '2024-01-15T10:35:00Z',
      data: {
        id: 1,
        user_id: 'user_123',
        market_id: 1,
        outcome: 'fighter_a_wins',
        amount: 100,
        odds: 1.5,
        status: 'ACTIVE',
        created_at: '2024-01-15T10:35:00Z',
      },
    },
    retryPolicy: {
      maxRetries: 5,
      backoffMs: 1000,
      timeout: 30000,
    },
  },

  'market.resolved': {
    name: 'Market Resolved',
    description: 'Fired when a market is resolved with an outcome',
    triggers: [
      'Oracle reports match outcome',
      'Admin manually resolves market',
    ],
    schema: {
      type: 'object',
      properties: {
        event: { type: 'string', example: 'market.resolved' },
        timestamp: { type: 'string', format: 'date-time' },
        data: {
          type: 'object',
          properties: {
            market_id: { type: 'integer' },
            outcome: { type: 'string' },
            resolved_at: { type: 'string', format: 'date-time' },
            winning_bets_count: { type: 'integer' },
            total_payout: { type: 'number' },
          },
        },
      },
    },
    example: {
      event: 'market.resolved',
      timestamp: '2024-01-20T14:00:00Z',
      data: {
        market_id: 1,
        outcome: 'fighter_a_wins',
        resolved_at: '2024-01-20T14:00:00Z',
        winning_bets_count: 150,
        total_payout: 15000,
      },
    },
    retryPolicy: {
      maxRetries: 5,
      backoffMs: 1000,
      timeout: 30000,
    },
  },

  'dispute.created': {
    name: 'Dispute Created',
    description: 'Fired when a user creates a dispute',
    triggers: ['User disputes a market outcome'],
    schema: {
      type: 'object',
      properties: {
        event: { type: 'string', example: 'dispute.created' },
        timestamp: { type: 'string', format: 'date-time' },
        data: {
          type: 'object',
          properties: {
            dispute_id: { type: 'integer' },
            market_id: { type: 'integer' },
            user_id: { type: 'string' },
            reason: { type: 'string' },
            status: { type: 'string' },
            created_at: { type: 'string', format: 'date-time' },
          },
        },
      },
    },
    example: {
      event: 'dispute.created',
      timestamp: '2024-01-21T10:00:00Z',
      data: {
        dispute_id: 1,
        market_id: 1,
        user_id: 'user_123',
        reason: 'Incorrect outcome reported',
        status: 'OPEN',
        created_at: '2024-01-21T10:00:00Z',
      },
    },
  },

  'user.verified': {
    name: 'User Verified',
    description: 'Fired when a user completes email verification',
    triggers: ['User clicks email verification link'],
    schema: {
      type: 'object',
      properties: {
        event: { type: 'string', example: 'user.verified' },
        timestamp: { type: 'string', format: 'date-time' },
        data: {
          type: 'object',
          properties: {
            user_id: { type: 'string' },
            email: { type: 'string', format: 'email' },
            verified_at: { type: 'string', format: 'date-time' },
          },
        },
      },
    },
    example: {
      event: 'user.verified',
      timestamp: '2024-01-15T11:00:00Z',
      data: {
        user_id: 'user_123',
        email: 'user@example.com',
        verified_at: '2024-01-15T11:00:00Z',
      },
    },
  },
};

/**
 * WebSocket subscriptions catalog
 */
export const WEBSOCKET_SUBSCRIPTIONS: Record<string, WebSocketSubscription> = {
  'market_updates': {
    channel: 'market_updates:{market_id}',
    description:
      'Subscribe to real-time updates for a specific market (odds changes, new bets, etc.)',
    messages: [
      {
        type: 'odds_updated',
        description: 'Market odds have changed',
        schema: {
          type: 'object',
          properties: {
            market_id: { type: 'integer' },
            outcome_a_odds: { type: 'number' },
            outcome_b_odds: { type: 'number' },
            timestamp: { type: 'string', format: 'date-time' },
          },
        },
        example: {
          type: 'odds_updated',
          market_id: 1,
          outcome_a_odds: 1.8,
          outcome_b_odds: 2.1,
          timestamp: '2024-01-15T10:30:00Z',
        },
      },
      {
        type: 'bet_placed',
        description: 'New bet placed on this market',
        schema: {
          type: 'object',
          properties: {
            bet_id: { type: 'integer' },
            outcome: { type: 'string' },
            amount: { type: 'number' },
            timestamp: { type: 'string', format: 'date-time' },
          },
        },
        example: {
          type: 'bet_placed',
          bet_id: 100,
          outcome: 'fighter_a_wins',
          amount: 100,
          timestamp: '2024-01-15T10:35:00Z',
        },
      },
    ],
    example: `const ws = new WebSocket('wss://api.bankerchanger.com/ws');
ws.onopen = () => {
  ws.send(JSON.stringify({
    type: 'subscribe',
    channel: 'market_updates:1'
  }));
};
ws.onmessage = (event) => {
  const msg = JSON.parse(event.data);
  console.log('Market update:', msg);
};`,
  },

  'leaderboard': {
    channel: 'leaderboard:{period}',
    description: 'Real-time leaderboard rankings (daily, weekly, all-time)',
    messages: [
      {
        type: 'rank_updated',
        description: 'Leaderboard ranking has changed',
        schema: {
          type: 'object',
          properties: {
            user_id: { type: 'string' },
            rank: { type: 'integer' },
            score: { type: 'number' },
            change: { type: 'integer', description: 'Rank change from previous' },
            timestamp: { type: 'string', format: 'date-time' },
          },
        },
        example: {
          type: 'rank_updated',
          user_id: 'user_123',
          rank: 5,
          score: 15000,
          change: -2,
          timestamp: '2024-01-15T10:40:00Z',
        },
      },
    ],
    example: `ws.send(JSON.stringify({
  type: 'subscribe',
  channel: 'leaderboard:daily'
}));`,
  },

  'user_activity': {
    channel: 'user_activity',
    description: 'Real-time activity feed for authenticated user',
    messages: [
      {
        type: 'bet_notification',
        description: 'Your bet status changed',
        schema: {
          type: 'object',
          properties: {
            bet_id: { type: 'integer' },
            status: { type: 'string' },
            payout: { type: 'number' },
          },
        },
        example: {
          type: 'bet_notification',
          bet_id: 100,
          status: 'WON',
          payout: 150,
        },
      },
    ],
    example: `ws.send(JSON.stringify({
  type: 'subscribe',
  channel: 'user_activity'
}));`,
  },
};

/**
 * Generate webhook documentation in Markdown
 */
export function generateWebhookMarkdown(): string {
  let md = `# Webhook Documentation\n\n`;

  md += `## Overview\n`;
  md += `Webhooks allow your application to receive real-time notifications about events happening on the BANKERCHANGER platform.\n\n`;

  md += `### Delivery Guarantees\n`;
  md += `- **At-least-once delivery**: Events are retried with exponential backoff\n`;
  md += `- **Ordering**: Events for a resource are delivered in order\n`;
  md += `- **Timeout**: 30-second timeout per request\n\n`;

  md += `### Retry Policy\n`;
  md += `Webhook deliveries are retried up to 5 times with exponential backoff:\n`;
  md += `- Attempt 1: Immediate\n`;
  md += `- Attempt 2: After 1s\n`;
  md += `- Attempt 3: After 2s\n`;
  md += `- Attempt 4: After 4s\n`;
  md += `- Attempt 5: After 8s\n\n`;

  md += `## Events\n\n`;

  for (const [eventKey, event] of Object.entries(WEBHOOK_EVENTS)) {
    md += `### ${event.name}\n`;
    md += `**Event**: \`${eventKey}\`\n\n`;
    md += `${event.description}\n\n`;

    md += `**Triggers**:\n`;
    for (const trigger of event.triggers) {
      md += `- ${trigger}\n`;
    }
    md += `\n`;

    md += `**Example Payload**:\n`;
    md += '```json\n';
    md += JSON.stringify(event.example, null, 2);
    md += '\n```\n\n';

    if (event.retryPolicy) {
      md += `**Retry Policy**:\n`;
      md += `- Max retries: ${event.retryPolicy.maxRetries}\n`;
      md += `- Backoff: ${event.retryPolicy.backoffMs}ms\n`;
      md += `- Timeout: ${event.retryPolicy.timeout}ms\n\n`;
    }
  }

  return md;
}

/**
 * Generate WebSocket documentation in Markdown
 */
export function generateWebSocketMarkdown(): string {
  let md = `# WebSocket Documentation\n\n`;

  md += `## Overview\n`;
  md += `The WebSocket API provides real-time bidirectional communication for subscribing to live market data, leaderboard updates, and user activity.\n\n`;

  md += `### Connection\n`;
  md += `\`\`\`\n`;
  md += `wss://api.bankerchanger.com/ws\n`;
  md += `\`\`\`\n\n`;

  md += `### Authentication\n`;
  md += `Include your JWT token in the initial subscribe message:\n`;
  md += `\`\`\`json\n`;
  md += JSON.stringify(
    {
      type: 'subscribe',
      channel: 'user_activity',
      token: 'your_jwt_token',
    },
    null,
    2,
  );
  md += `\n\`\`\`\n\n`;

  md += `## Channels\n\n`;

  for (const [key, subscription] of Object.entries(WEBSOCKET_SUBSCRIPTIONS)) {
    md += `### ${subscription.channel}\n`;
    md += `${subscription.description}\n\n`;

    md += `**Example**:\n`;
    md += '```javascript\n';
    md += subscription.example;
    md += '\n```\n\n';

    md += `**Messages**:\n`;
    for (const msg of subscription.messages) {
      md += `#### ${msg.type}\n`;
      md += `${msg.description}\n`;
      md += '```json\n';
      md += JSON.stringify(msg.example, null, 2);
      md += '\n```\n\n';
    }
  }

  return md;
}

/**
 * Generate full webhook and WebSocket documentation
 */
export function generateWebhookAndWebSocketDocs(): { webhooks: string; websockets: string } {
  return {
    webhooks: generateWebhookMarkdown(),
    websockets: generateWebSocketMarkdown(),
  };
}
