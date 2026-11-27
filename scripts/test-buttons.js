require('dotenv').config();

(async () => {
  const token = process.env.WHATSAPP_TOKEN;
  const phoneNumberId = process.env.WHATSAPP_PHONE_NUMBER_ID;
  const to = process.env.TEST_PHONE;

  const res = await fetch(
    `https://graph.facebook.com/v21.0/${phoneNumberId}/messages`,
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        messaging_product: 'whatsapp',
        to,
        type: 'interactive',
        interactive: {
          type: 'button',
          body: { text: 'Boa tarde! Como posso ajudar?' },
          action: {
            buttons: [
              { type: 'reply', reply: { id: 'menu:agendar', title: 'Agendar horário' } },
              { type: 'reply', reply: { id: 'menu:avisar', title: 'Ser avisado' } },
              { type: 'reply', reply: { id: 'menu:ajuda', title: 'Falar c/ atendente' } },
            ],
          },
        },
      }),
    }
  );

  console.log('Status HTTP:', res.status);
  console.log('Resposta:', await res.text());
})();