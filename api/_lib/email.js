const nodemailer = require('nodemailer');
const { escapeHtml } = require('./validation');

/**
 * Creates a Nodemailer SMTP transporter from environment variables.
 */
function createSmtpTransporter() {
  return nodemailer.createTransport({
    host: process.env.SMTP_HOST || 'smtp.gmail.com',
    port: parseInt(process.env.SMTP_PORT || '465', 10),
    secure: process.env.SMTP_SECURE !== 'false',
    auth: {
      user: process.env.SMTP_USER,
      pass: process.env.SMTP_PASS
    }
  });
}

/**
 * Builds and sends admin notification and customer confirmation emails using the existing templates.
 */
async function sendEnquiryEmails(sanitized, options = {}) {
  const { name, phone, email, interest, message } = sanitized;
  const submissionTime = new Date().toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' });

  const transporter = options.transporter ?? createSmtpTransporter();
  if (!options.transporter && (!process.env.SMTP_USER || !process.env.SMTP_PASS)) {
    throw new Error('SMTP_NOT_CONFIGURED');
  }

  const smtpSender = process.env.SMTP_USER || 'no-reply@karthikeyanfoundations.com';
  const adminReceiver = process.env.RECEIVER_EMAIL || 'raghulk966@gmail.com';

  const safeNameHtml = escapeHtml(name);
  const safePhoneHtml = escapeHtml(phone);
  const safeEmailHtml = escapeHtml(email || 'Not provided');
  const safeInterestHtml = escapeHtml(interest);
  const safeMessageHtml = escapeHtml(message || 'No message provided');
  const safeTimeHtml = escapeHtml(submissionTime);

  const adminMailOptions = {
    from: `"KF Web Portal" <${smtpSender}>`,
    to: adminReceiver,
    subject: `New Enquiry Received - ${interest}`,
    text: `
New Enquiry Details:
----------------------------------------
Full Name: ${name}
Phone Number: ${phone}
Email Address: ${email || 'Not provided'}
Interested In: ${interest}
Submission Time: ${submissionTime}

Message:
${message || 'No message provided'}
----------------------------------------
    `,
    html: `
        <div style="font-family: 'Outfit', Arial, sans-serif; max-width: 600px; border: 1px solid #eeeeee; padding: 25px; border-radius: 12px; background: #ffffff;">
          <h2 style="color: #7b2d26; border-bottom: 2px solid #7b2d26; padding-bottom: 10px; margin-top: 0;">New Enquiry Received</h2>
          <table style="width: 100%; border-collapse: collapse; margin: 20px 0;">
            <tr style="background: #f9f9f9;"><td style="padding: 10px; font-weight: bold; width: 35%;">Full Name:</td><td style="padding: 10px;">${safeNameHtml}</td></tr>
            <tr><td style="padding: 10px; font-weight: bold;">Phone Number:</td><td style="padding: 10px;">${safePhoneHtml}</td></tr>
            <tr style="background: #f9f9f9;"><td style="padding: 10px; font-weight: bold;">Email Address:</td><td style="padding: 10px;">${safeEmailHtml}</td></tr>
            <tr><td style="padding: 10px; font-weight: bold;">Interested In:</td><td style="padding: 10px; color: #7b2d26; font-weight: bold;">${safeInterestHtml}</td></tr>
            <tr style="background: #f9f9f9;"><td style="padding: 10px; font-weight: bold;">Submission Time:</td><td style="padding: 10px; font-size: 0.9rem; color: #666666;">${safeTimeHtml}</td></tr>
          </table>
          <h3 style="color: #7b2d26; margin-bottom: 8px;">Customer Message:</h3>
          <div style="background: #f5f5f5; padding: 15px; border-radius: 6px; white-space: pre-wrap; line-height: 1.6; color: #333333;">${safeMessageHtml}</div>
        </div>
      `
  };

  const adminInfo = await transporter.sendMail(adminMailOptions);
  console.log('Enquiry notification sent to admin. MessageID:', adminInfo.messageId);

  let customerInfo = null;
  if (email && email.trim() !== '') {
    const customerMailOptions = {
      from: `"Karthikeyan Foundations" <${smtpSender}>`,
      to: email,
      subject: 'Thank You for Contacting Karthikeyan Foundations',
      text: `
Dear ${name},

Thank you for reaching out to Karthikeyan Foundations. We have successfully received your enquiry regarding "${interest}".

Our team is currently reviewing your request and will contact you shortly at ${phone} to discuss details.

Best Regards,
The Team,
Karthikeyan Foundations
Phone: +91 9551274777 / 9444028656
Email: karthikeyanfoundations@gmail.com
Office: No-9, V P Colony, 1st Cross Street, Ayanavaram, Chennai - 600 023
      `,
      html: `
          <div style="font-family: 'Outfit', Arial, sans-serif; max-width: 600px; margin: 0 auto; border: 1px solid #e2deda; border-radius: 12px; overflow: hidden; background: #ffffff; box-shadow: 0 4px 15px rgba(0,0,0,0.05);">
            <div style="background: linear-gradient(135deg, #5c1f1a 0%, #7b2d26 100%); padding: 30px; text-align: center; color: #ffffff;">
              <h2 style="margin: 0; font-size: 1.6rem; letter-spacing: 0.05em; text-transform: uppercase;">Karthikeyan Foundations</h2>
              <p style="margin: 5px 0 0 0; font-size: 0.9rem; opacity: 0.85; font-style: italic;">Promoters and Builders since 1992</p>
            </div>
            
            <div style="padding: 30px; color: #333333; line-height: 1.7;">
              <p style="font-size: 1.1rem; margin-top: 0;">Dear <strong>${safeNameHtml}</strong>,</p>
              
              <p>Thank you for reaching out to us. We have received your interest regarding <strong>${safeInterestHtml}</strong> and our team is currently reviewing your details.</p>
              
              <p>One of our representatives will contact you shortly at <strong>${safePhoneHtml}</strong> to discuss options and share relevant details.</p>
              
              <div style="background: #fcf9f7; border-left: 4px solid #7b2d26; padding: 15px; border-radius: 0 8px 8px 0; margin: 25px 0;">
                <h4 style="margin: 0 0 5px 0; color: #7b2d26;">Summary of your enquiry:</h4>
                <ul style="margin: 0; padding-left: 20px; font-size: 0.95rem;">
                  <li><strong>Project/Service:</strong> ${safeInterestHtml}</li>
                  <li><strong>Date/Time:</strong> ${safeTimeHtml}</li>
                </ul>
              </div>
              
              <p style="margin-bottom: 0;">Warm Regards,</p>
              <p style="margin-top: 5px; font-weight: bold; color: #7b2d26;">Karthikeyan Foundations Team</p>
            </div>
            
            <div style="background: #f7f7f7; padding: 20px; border-top: 1px solid #eeeeee; text-align: center; font-size: 0.85rem; color: #666666;">
              <p style="margin: 0 0 8px 0;"><strong>Office:</strong> No-9, V P Colony, 1st Cross Street, Ayanavaram, Chennai - 600 023</p>
              <p style="margin: 0;"><strong>Phone:</strong> +91 9551274777 / 9444028656 | <strong>Email:</strong> karthikeyanfoundations@gmail.com</p>
            </div>
          </div>
        `
    };

    customerInfo = await transporter.sendMail(customerMailOptions);
    console.log('Confirmation email sent to customer. MessageID:', customerInfo.messageId);
  }

  return { adminInfo, customerInfo };
}

module.exports = {
  createSmtpTransporter,
  sendEnquiryEmails
};
