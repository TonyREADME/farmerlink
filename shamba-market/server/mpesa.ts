
export function getMpesaConfig() {
  const env = (process.env.MPESA_ENV || 'sandbox').toLowerCase();
  const required = ['MPESA_CONSUMER_KEY','MPESA_CONSUMER_SECRET','MPESA_SHORTCODE','MPESA_PASSKEY','MPESA_CALLBACK_URL'];
  const missing = required.filter(name => !process.env[name]?.trim());
  if (env !== 'sandbox') throw new Error('Live M-PESA processing is disabled. Sandbox configuration is required.');
  if (missing.length) throw new Error(`M-PESA sandbox configuration is incomplete: ${missing.join(', ')}`);
  return {
    env,
    consumerKey: process.env.MPESA_CONSUMER_KEY!,
    consumerSecret: process.env.MPESA_CONSUMER_SECRET!,
    shortcode: process.env.MPESA_SHORTCODE!,
    passkey: process.env.MPESA_PASSKEY!,
    callbackUrl: process.env.MPESA_CALLBACK_URL!,
    baseUrl: 'https://sandbox.safaricom.co.ke'
  };
}

export async function requestMpesaAccessToken() {
  const config = getMpesaConfig();
  const credentials = Buffer.from(`${config.consumerKey}:${config.consumerSecret}`).toString('base64');
  const response = await fetch(`${config.baseUrl}/oauth/v1/generate?grant_type=client_credentials`, {
    headers: { Authorization: `Basic ${credentials}` }
  });
  const data = await response.json() as { access_token?: string; errorMessage?: string };
  if (!response.ok || !data.access_token) throw new Error(data.errorMessage || 'Could not authenticate with M-PESA Daraja.');
  return data.access_token;
}

export async function initiateStkPush(input: {phone:string;amount:number;orderId:number}) {
  const config = getMpesaConfig();
  const accessToken = await requestMpesaAccessToken();
  const timestamp = new Date().toISOString().replace(/[-T:.Z]/g, '').slice(0, 14);
  const password = Buffer.from(`${config.shortcode}${config.passkey}${timestamp}`).toString('base64');
  const phone = input.phone.replace(/\D/g, '').replace(/^0/, '254').replace(/^\+/, '');
  const response = await fetch(`${config.baseUrl}/mpesa/stkpush/v1/processrequest`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${accessToken}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      BusinessShortCode: config.shortcode,
      Password: password,
      Timestamp: timestamp,
      TransactionType: 'CustomerPayBillOnline',
      Amount: Math.round(input.amount),
      PartyA: phone,
      PartyB: config.shortcode,
      PhoneNumber: phone,
      CallBackURL: config.callbackUrl,
      AccountReference: `SHAMBA-${input.orderId}`,
      TransactionDesc: `Shamba Market order ${input.orderId}`
    })
  });
  const data = await response.json() as {
    MerchantRequestID?: string; CheckoutRequestID?: string; ResponseCode?: string;
    ResponseDescription?: string; errorMessage?: string
  };
  if (!response.ok || data.ResponseCode !== '0' || !data.CheckoutRequestID) {
    throw new Error(data.errorMessage || data.ResponseDescription || 'M-PESA could not initiate payment.');
  }
  return data;
}

export function normalizeMpesaPhone(phone:string) {
  const digits=phone.replace(/\D/g,'');
  if(digits.startsWith('0')&&digits.length===10) return `254${digits.slice(1)}`;
  if(digits.startsWith('254')&&digits.length===12) return digits;
  throw new Error('Enter a valid Kenyan M-PESA phone number.');
}

export function parseMpesaCallback(body:any) {
  const callback=body?.Body?.stkCallback;
  if(!callback?.CheckoutRequestID||!Number.isFinite(Number(callback.ResultCode))) throw new Error('Invalid callback.');
  const items=Array.isArray(callback.CallbackMetadata?.Item)?callback.CallbackMetadata.Item:[];
  const amountItem=items.find((item:any)=>item?.Name==='Amount');
  const receiptItem=items.find((item:any)=>item?.Name==='MpesaReceiptNumber');
  return {
    checkoutRequestId:String(callback.CheckoutRequestID),
    resultCode:Number(callback.ResultCode),
    amount:amountItem?.Value==null?null:Number(amountItem.Value),
    receipt:receiptItem?.Value?String(receiptItem.Value):null,
    description:typeof callback.ResultDesc==='string'?callback.ResultDesc:null
  };
}

export function isTerminalPaymentStatus(status:string) {
  return status==='successful'||status==='refunded';
}
