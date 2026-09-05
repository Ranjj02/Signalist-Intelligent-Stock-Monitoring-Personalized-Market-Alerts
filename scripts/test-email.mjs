import 'dotenv/config';
import nodemailer from 'nodemailer';

const transporter = nodemailer.createTransport({
    service: 'gmail',
    auth: {
        user: process.env.NODEMAILER_EMAIL,
        pass: process.env.NODEMAILER_PASSWORD,
    },
});

try {
    await transporter.verify();
    console.log('SMTP credentials OK');

    const info = await transporter.sendMail({
        from: `"Signalist" <${process.env.NODEMAILER_EMAIL}>`,
        to: process.env.NODEMAILER_EMAIL, // send to yourself
        subject: 'Signalist test',
        text: 'If you are reading this, mail delivery works.',
    });

    console.log('Sent:', info.messageId);
} catch (err) {
    console.error('Mail failed:', err.message);
}