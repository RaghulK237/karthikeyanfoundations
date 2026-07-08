const express = require('express');
const nodemailer = require('nodemailer');
const cors = require('cors');
const path = require('path');
require('dotenv').config();

const app = express();
const PORT = process.env.PORT || 3000;

// Enable CORS and JSON parsing
app.use(cors());
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

// Serve static website files from current directory
app.use(express.static(__dirname));

// POST endpoint for enquiry submission
app.post('/api/enquiry', async (req, res) => {
  const { name, phone, email, interest, message } = req.body;
  const submissionTime = new Date().toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' });

  // Basic validation
  if (!name || !phone || !interest) {
    return res.status(400).json({
      success: false,
      message: 'Validation failed. Name, Phone, and Interest fields are required.'
    });
  }

  console.log(`[${submissionTime}] Received enquiry from: ${name} (${email || 'No email provided'})`);

  // Verify SMTP variables are configured
  if (!process.env.SMTP_USER || !process.env.SMTP_PASS) {
    console.error('SMTP configuration missing in environment variables. Please check your .env file.');
    return res.status(500).json({
      success: false,
      message: 'SMTP settings not configured on the server. Fallback to client-side mailto is available.'
    });
  }

  // Create transporter configuration
  const transporter = nodemailer.createTransport({
    host: process.env.SMTP_HOST || 'smtp.gmail.com',
    port: parseInt(process.env.SMTP_PORT || '465'),
    secure: process.env.SMTP_SECURE !== 'false', // True for 465, false for 587
    auth: {
      user: process.env.SMTP_USER,
      pass: process.env.SMTP_PASS
    }
  });

  try {
    // 1. Send Email to Admin (raghulk966@gmail.com)
    const adminReceiver = process.env.RECEIVER_EMAIL || 'raghulk966@gmail.com';
    const adminMailOptions = {
      from: `"KF Web Portal" <${process.env.SMTP_USER}>`,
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
            <tr style="background: #f9f9f9;"><td style="padding: 10px; font-weight: bold; width: 35%;">Full Name:</td><td style="padding: 10px;">${name}</td></tr>
            <tr><td style="padding: 10px; font-weight: bold;">Phone Number:</td><td style="padding: 10px;">${phone}</td></tr>
            <tr style="background: #f9f9f9;"><td style="padding: 10px; font-weight: bold;">Email Address:</td><td style="padding: 10px;">${email || 'Not provided'}</td></tr>
            <tr><td style="padding: 10px; font-weight: bold;">Interested In:</td><td style="padding: 10px; color: #7b2d26; font-weight: bold;">${interest}</td></tr>
            <tr style="background: #f9f9f9;"><td style="padding: 10px; font-weight: bold;">Submission Time:</td><td style="padding: 10px; font-size: 0.9rem; color: #666666;">${submissionTime}</td></tr>
          </table>
          <h3 style="color: #7b2d26; margin-bottom: 8px;">Customer Message:</h3>
          <div style="background: #f5f5f5; padding: 15px; border-radius: 6px; white-space: pre-wrap; line-height: 1.6; color: #333333;">${message || 'No message provided'}</div>
        </div>
      `
    };

    const adminInfo = await transporter.sendMail(adminMailOptions);
    console.log('Enquiry notification sent to admin. MessageID:', adminInfo.messageId);

    // 2. Send Professional Confirmation Email to Customer (if email is provided)
    if (email && email.trim() !== '') {
      const customerMailOptions = {
        from: `"Karthikeyan Foundations" <${process.env.SMTP_USER}>`,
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
              <p style="font-size: 1.1rem; margin-top: 0;">Dear <strong>${name}</strong>,</p>
              
              <p>Thank you for reaching out to us. We have received your interest regarding <strong>${interest}</strong> and our team is currently reviewing your details.</p>
              
              <p>One of our representatives will contact you shortly at <strong>${phone}</strong> to discuss options and share relevant details.</p>
              
              <div style="background: #fcf9f7; border-left: 4px solid #7b2d26; padding: 15px; border-radius: 0 8px 8px 0; margin: 25px 0;">
                <h4 style="margin: 0 0 5px 0; color: #7b2d26;">Summary of your enquiry:</h4>
                <ul style="margin: 0; padding-left: 20px; font-size: 0.95rem;">
                  <li><strong>Project/Service:</strong> ${interest}</li>
                  <li><strong>Date/Time:</strong> ${submissionTime}</li>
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

      const customerInfo = await transporter.sendMail(customerMailOptions);
      console.log('Confirmation email sent to customer. MessageID:', customerInfo.messageId);
    }

    res.status(200).json({
      success: true,
      message: 'Enquiry submitted successfully. Confirmation email sent.'
    });

  } catch (error) {
    console.error('Nodemailer Error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to send enquiry email. Standard fallback available.',
      error: error.message
    });
  }
});

// Fallback route to serve index.html for single page routing
app.get('*', (req, res) => {
  res.sendFile(path.join(__dirname, 'index.html'));
});

app.listen(PORT, () => {
  console.log(`==================================================`);
  console.log(` Karthikeyan Foundations Server is running!`);
  console.log(` Local URL: http://localhost:${PORT}`);
  console.log(`==================================================`);
});
