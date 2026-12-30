# Running Three Womens Kitchen day to day

For the owner and staff. Everything here is done at **your-website/admin**, on a computer or a phone.

## Every day

1. **Dashboard** shows what waits for you. The bell shows the same on every page.
2. **Bookings:** open each new request, then ask for payment (the full amount, which confirms it) or confirm it yourself. Check the address too, unless you have set "Farthest event" under **Settings**. Confirm only what you can cook: a confirmation is a promise, and the customer gets a message.
3. **Snack orders:** accept, pack, send, mark as delivered. The customer can follow each step.
4. **Callbacks:** call back at the time the customer chose, then mark it as done.
5. **Daily menu:** choose today's dishes and publish. When something runs out, mark it as sold out.

## What staff can do

People with the role **Staff** can look and print, and change nothing. To accept orders, take payments or change the menu, a person needs the role **Admin**.

1. Under **Staff**, a super admin adds the person with their email, a first password and the role Staff.
2. They sign in at **your-website/admin** and change the password under the round account button.
3. Under **Catering, Bookings** and **Snacks, Snack orders** they open an order and press **Print for the kitchen**. The slip shows guests, day, delivery time, dishes and food instructions, without prices. It says so clearly if the order is not confirmed yet.

## When something changes

| You want to | Go to |
|---|---|
| Change a price, a dish list or a photograph of a menu | Menus |
| Add a breakfast menu | Menus, Add breakfast menu |
| Add a menu that an event shows | Events, Add menu beside the event, or tick the event on the menu |
| Add or delete a breakfast item | Menus, any menu, Breakfast under Dishes |
| Add a dish, or show it on the homepage | Dishes |
| Change any other picture | Where the thing itself is: Events, Products, Snack categories, Offers. The logo and the large home page photograph are in Settings. Upload it from your device, or paste its link |
| Set the times for tiffin, lunch and dinner | Settings |
| Close a day, or a whole holiday week | Dates |
| Tell customers about an offer | Offers. It is an announcement: change the prices under Menus or Products |
| Add a type of event, or set its fewest guests | Catering, Events |
| Show or hide today's menu on the website | Catering, Daily menu |
| Change the “Starting from” price | Settings, Your business |
| Add a snack, change its price, count its stock | Products |
| Change what delivery costs, for catering or for snacks | Delivery Settings. Each has its own minimum, maximum and charge per kilometre |
| Change how far catering or snacks go, minimum orders or a road distance | Delivery Settings |
| Set the delivery charge of a booking whose distance was not known | Bookings, then the booking. Do this before you ask for payment |
| Change phone numbers, hours, policies, or stop taking orders | Settings |
| Give someone access, or take it away | Staff |
| Delete a menu, dish, product, pack, category or event | **Delete** beside it in its list, then **Yes, delete it**. There is no way back; choose **Hide** if you may want it again |
| Delete an old test booking or order | Open it, cancel it, then **Delete**. One with a payment stays, for your records |
| Change what a message says, or switch it off | Messages |
| Give money back | Payments, then the payment |

Changes show on the website at once. They never alter bookings and orders already made: those keep the price and policy the customer agreed to.

## Good habits

- Give each person their own account. Use **Staff** for those who only need to see and print orders, and remove accounts when people leave.
- While online payment is off, customers with something to pay see the text under **Settings**, "How to pay without online payment". If it is empty, they read that you will contact them.
- Record cash and bank transfers under **Payments** on the booking or order. Otherwise the balance and the reports are wrong.
- Never ask a customer for their sign-in code or card details.
- To close for a while, switch off booking and snack ordering under **Settings**. The website stays up and offers WhatsApp instead.

## When something is wrong

| What you see | What to do |
|---|---|
| "The email or password is wrong" several times | Wait 15 minutes; the account is locked for safety. If the password is lost, a super admin sets a new one under Staff. If you are the only super admin, ask your developer (see `staff:create --reset` in deployment.md) |
| A message shows "Failed" | Open Messages, read the reason, and send it again. Call the customer if it is urgent |
| A customer paid but it does not show | Wait ten minutes: the system asks Razorpay by itself. Then compare with the Razorpay dashboard |
| Customers say no code arrives | Check the balance and status of the MSG91 account first |
| The website is down | Check the status pages of the hosting companies, then call your developer |
