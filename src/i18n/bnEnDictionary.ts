export type AppLanguage = 'bn' | 'en';

const BN_DIGIT_MAP: Record<string, string> = {
  '০': '0',
  '১': '1',
  '২': '2',
  '৩': '3',
  '৪': '4',
  '৫': '5',
  '৬': '6',
  '৭': '7',
  '৮': '8',
  '৯': '9',
};

export function bnDigitsToEn(input: string): string {
  return input.replace(/[০-৯]/g, (d) => BN_DIGIT_MAP[d] ?? d);
}

/**
 * Exact-match dictionary covering BAPARI SHOP UI labels across:
 * Header, Homepage, Product, Category, Cart, Order, Customer Profile,
 * Admin Panel, Dashboard, Invoice, Notification, Footer, Support,
 * Settings, Reports, Popups, Buttons, Errors, and Success messages.
 */
export const EXACT_BN_TO_EN: Record<string, string> = {
  // Common actions & buttons
  'সব': 'All',
  'সকল': 'All',
  'বন্ধ করুন': 'Close',
  'বন্ধ': 'Closed',
  'চালু': 'Active',
  'চালু করুন': 'Enable',
  'বন্ধ আছে': 'Disabled',
  'চালু আছে': 'Enabled',
  'খুলুন': 'Open',
  'দেখুন': 'View',
  'সম্পাদনা': 'Edit',
  'এডিট করুন': 'Edit',
  'মুছে ফেলুন': 'Delete',
  'বাদ দিন': 'Remove',
  'সরিয়ে ফেলুন': 'Remove',
  'বাতিল': 'Cancel',
  'বাতিল করুন': 'Cancel',
  'হ্যাঁ, বাতিল করুন': 'Yes, Cancel',
  'হ্যাঁ': 'Yes',
  'না': 'No',
  'ঠিক আছে': 'OK',
  'নিশ্চিত করুন': 'Confirm',
  'কনফার্ম করুন': 'Confirm',
  'সংরক্ষণ করুন': 'Save',
  'পরিবর্তন সেভ করুন': 'Save Changes',
  'পরিবর্তন সংরক্ষণ করুন': 'Save Changes',
  'সেভ ও কনফার্ম করুন': 'Save & Confirm',
  'সেভ করুন': 'Save',
  'সংরক্ষণ হচ্ছে...': 'Saving...',
  'আপডেট হচ্ছে...': 'Updating...',
  'আপডেট করুন': 'Update',
  'যাচাই হচ্ছে...': 'Verifying...',
  'বাতিল হচ্ছে...': 'Cancelling...',
  'লোড হচ্ছে...': 'Loading...',
  'সিস্টেম লোড হচ্ছে': 'Loading system',
  'সিস্টেম লোড হচ্ছে...': 'Loading system...',
  'তৈরি হচ্ছে...': 'Generating...',
  'তৈরি করুন': 'Create',
  'যোগ করুন': 'Add',
  'যুক্ত করুন': 'Add',
  'নতুন যুক্ত করুন': 'Add New',
  'নতুন যোগ করুন': 'Add New',
  'রিসেট করুন': 'Reset',
  'ফিল্টার': 'Filter',
  'খুঁজুন': 'Search',
  'খোঁজা মুছুন': 'Clear search',
  'লেখা মুছুন': 'Clear text',
  'নির্বাচন করুন': 'Select',
  'সব সিলেক্ট': 'Select All',
  'প্রিন্ট': 'Print',
  'প্রিন্ট করুন': 'Print',
  'ডাউনলোড': 'Download',
  'ডাউনলোড করুন': 'Download',
  'শেয়ার করুন': 'Share',
  'কপি করুন': 'Copy',
  'কপি হয়েছে': 'Copied',
  'পিছনে যান': 'Go Back',
  'ফিরে যান': 'Go Back',
  'হোমে ফিরুন': 'Back to Home',
  'হোমে যান': 'Go Home',
  'রিফ্রেশ করুন': 'Refresh',
  'পুনরায় চেষ্টা করুন': 'Try Again',
  'আবার চেষ্টা করুন': 'Try Again',
  'আরও দেখুন': 'See More',
  'সব দেখুন': 'View All',
  'সব প্রোডাক্ট দেখুন': 'View All Products',
  'এখনই দেখুন': 'View Now',
  'কমান': 'Decrease',
  'বাড়ান': 'Increase',
  'পরবর্তী': 'Next',
  'পূর্ববর্তী': 'Previous',
  'আগের দিন': 'Previous Day',
  'পরের দিন': 'Next Day',

  // Theme, Dark Mode, Appearance & Login Page Customization
  'ডার্ক মোড': 'Dark Mode',
  'লাইট মোড': 'Light Mode',
  'ডার্ক থিম চালু আছে': 'Dark theme active',
  'লাইট থিম চালু আছে': 'Light theme active',
  'ডার্ক মোড চালু করুন': 'Turn on Dark Mode',
  'ডার্ক মোড বন্ধ করুন': 'Turn off Dark Mode',
  'থিম ও ভাষা': 'Appearance & Language',
  'ভাষা ও থিম': 'Language & Appearance',
  'ভাষা নির্বাচন করুন': 'Select Language',
  'পছন্দের ভাষা ও ডার্ক মোড নির্বাচন করুন': 'Choose your preferred language and dark mode',
  'লগইন ধরন নির্বাচন করুন': 'Select login type',
  'কাস্টমার ও অ্যাডমিন প্যানেলের জন্য আলাদা থিম সংরক্ষিত থাকে': 'Saved separately for Customer and Admin panels',
  'মালিক / স্টাফ': 'Owner / Staff',
  'আপনার অর্ডার ও প্রোফাইল দেখতে মোবাইল নম্বর দিন': 'Enter your mobile number to view your orders & profile',
  'লগইন করুন': 'Login',
  'অথবা': 'OR',
  'গেস্ট হিসেবে প্রবেশ করুন (নম্বর ছাড়া)': 'Continue as Guest (without number)',
  'আপনার Gmail যাচাই করা হচ্ছে...': 'Verifying your Gmail...',
  'অনুগ্রহ করে কিছুক্ষণ অপেক্ষা করুন': 'Please wait a moment',
  'এই Gmail অ্যাকাউন্টটি অন্য একটি ডিভাইসে বা ট্যাবে চালু আছে।': 'This Gmail account is active on another device or tab.',
  'আগের ডিভাইস লগআউট হচ্ছে...': 'Signing out previous device...',
  'অন্য ডিভাইস লগআউট করে এখানে লগইন করুন': 'Sign out other device & login here',
  'অন্য Gmail ব্যবহার করুন': 'Use another Gmail',
  'এই Gmail-এর অ্যাপ ব্যবহারের অনুমতি নেই। Admin-এর সঙ্গে যোগাযোগ করুন।': 'This Gmail is not authorized to use this app. Please contact Admin.',
  'অন্য Gmail দিয়ে চেষ্টা করুন': 'Try another Gmail',
  'লিংক নিশ্চিত করতে আপনার Gmail লিখুন': 'Enter your Gmail to confirm the link',
  'Gmail নিশ্চিত করুন': 'Confirm Gmail',
  'শুধুমাত্র অনুমোদিত Gmail দিয়ে সরাসরি প্রবেশ করুন — ইমেইলে কোনো মেসেজ বা লিংক পাঠানো হবে না। এক সময়ে একটি ডিভাইসেই লগইন থাকবে।': 'Sign in directly with an authorized Gmail — no email link or message is sent. Only one device stays logged in at a time.',
  'Google দিয়ে লগইন করুন': 'Sign in with Google',
  'সঠিক মোবাইল নম্বর দিন।': 'Please enter a valid mobile number.',
  'সঠিক Gmail ঠিকানা লিখুন।': 'Please enter a valid Gmail address.',
  'থ্রি-পিস': 'Three-Piece',
  'ব্যাপারী শপ': 'BAPARI SHOP',
  'Settings-এ ফিরুন': 'Back to Settings',
  'Customer ও Admin প্যানেলের সব কালার, প্রিসেট ও লাইভ প্রিভিউ': 'All colors, presets & live preview for Customer and Admin panels',
  'Theme Customization বর্তমানে উপলব্ধ নয়।': 'Theme Customization is currently unavailable.',
  'ব্যাকগ্রাউন্ড ছবি': 'Background Image',
  'ছবি আপলোড করুন': 'Upload Image',
  'ছবি পরিবর্তন করুন': 'Replace Image',
  'ছবি মুছে ফেলুন': 'Remove Image',
  'ডিফল্ট রিসেট': 'Reset Default',
  'সফট ব্লার': 'Soft Blur',
  'সফট গ্রেডিয়েন্ট': 'Soft Gradient',
  'ওভারলে টোন': 'Overlay Tone',
  'লাইভ প্রিভিউ': 'Live Preview',
  'আজ': 'Today',
  'হালনাগাদ': 'Refresh',
  'আপলোড করুন': 'Upload',
  'লগইন': 'Login',
  'Login করুন': 'Login',
  'লগআউট': 'Logout',
  'লক করুন': 'Lock',
  'অ্যাপ লক করুন': 'Lock App',
  'সাইন আপ': 'Sign Up',
  'ড্যাশবোর্ডে ফিরুন': 'Back to Dashboard',
  'সকল সেটিংসে ফিরুন': 'Back to All Settings',
  'প্রস্থান': 'Exit',
  'সফল হয়েছে': 'Success',
  'ব্যর্থ হয়েছে': 'Failed',
  'ত্রুটি': 'Error',
  'সতর্কতা': 'Warning',
  'তথ্য': 'Info',
  'নোট': 'Note',
  'বিবরণ': 'Description',
  'বিস্তারিত': 'Details',
  'বিস্তারিত দেখুন': 'View Details',
  'অ্যাকশন': 'Action',
  'অবস্থা': 'Status',
  'স্ট্যাটাস': 'Status',
  'তারিখ': 'Date',
  'সময়': 'Time',
  'নাম': 'Name',
  'ঠিকানা': 'Address',
  'মোবাইল': 'Mobile',
  'মোবাইল নম্বর': 'Mobile Number',
  'মোবাইল নম্বর *': 'Mobile Number *',
  'ফোন': 'Phone',
  'ফোন নম্বর': 'Phone Number',
  'ইমেইল': 'Email',
  'রেফারেন্স': 'Reference',
  'দেওয়া হয়নি': 'Not provided',
  'কিছুই পাওয়া যায়নি': 'Nothing found',
  'কোনো তথ্য নেই': 'No data available',
  'পাওয়া যায়নি': 'Not found',
  'মোট': 'Total',
  'সর্বমোট': 'Grand Total',
  'সর্বমোট (Grand Total)': 'Grand Total',
  'সাবটোটাল': 'Subtotal',
  'মোট মূল্য': 'Total Price',
  'দাম': 'Price',
  'মূল্য': 'Price',
  'একক মূল্য': 'Unit Price',
  'বিক্রয়মূল্য': 'Selling Price',
  'বিক্রয় মূল্য': 'Selling Price',
  'ক্রয়মূল্য': 'Purchase Price',
  'ক্রয় মূল্য': 'Purchase Price',
  'ছাড়': 'Discount',
  'ডিসকাউন্ট': 'Discount',
  'ছাড় / ডিসকাউন্ট (৳)': 'Discount (৳)',
  'মোট ছাড় (ডিসকাউন্ট)': 'Total Discount',
  'মোট ডিসকাউন্ট': 'Total Discount',
  'মোট ডিসকাউন্ট (৳)': 'Total Discount (৳)',
  'পরিমাণ': 'Quantity',
  'পরিমাণ *': 'Quantity *',
  'পিস': 'pcs',
  'জোড়া': 'pairs',
  'সাইজ': 'Size',
  'রঙ': 'Color',
  'কালার': 'Color',
  'কোড': 'Code',
  'SKU / কোড': 'SKU / Code',
  'ছবি': 'Image',
  'লোগো': 'Logo',
  'লোগো নেই': 'No Logo',
  'শপ নম্বর': 'Shop Number',
  'বাকি': 'Due',
  'বকেয়া': 'Due',
  'বকেয়া (Due)': 'Due',
  'মোট বকেয়া': 'Total Due',
  'মোট জমা': 'Total Paid',
  'জমা': 'Paid',
  'পরিশোধিত': 'Paid',
  'আংশিক পরিশোধিত': 'Partially Paid',
  'অপরিশোধিত': 'Unpaid',
  'ফ্রি': 'Free',
  'ফ্রি ডেলিভারি': 'Free Delivery',
  'অগ্রিম পেমেন্ট (Advance)': 'Advance Payment',
  'নগদ': 'Cash',
  'ক্যাশ': 'Cash',
  'ক্যাশ অন ডেলিভারি': 'Cash on Delivery',
  'মালিক': 'Owner',
  'মালিক (Owner)': 'Owner',
  'স্টাফ': 'Staff',
  'স্টাফ POS': 'Staff POS',
  'তৈরি করেছেন': 'Created By',

  // Header & Navigation (Customer Portal)
  'পণ্য তালিকা': 'Products',
  'অর্ডার ট্র্যাকিং': 'Order Tracking',
  'ভাউচার': 'Vouchers',
  'আমাদের শপ সম্পর্কে': 'About Us',
  'সার্চ বন্ধ করুন': 'Close Search',
  'পণ্য খুঁজুন': 'Search Products',
  'উইশলিস্ট (পছন্দের পণ্য)': 'Wishlist (Favorites)',
  'উইশলিস্ট': 'Wishlist',
  'শপিং কার্ট': 'Shopping Cart',
  'কার্ট': 'Cart',
  'আমার প্রোফাইল ও লগইন': 'My Profile & Login',
  'প্রোফাইল': 'Profile',
  'প্রোফাইল / লগইন': 'Profile / Login',
  'মেনু': 'Menu',
  'মেনু বন্ধ করুন': 'Close Menu',
  'অ্যাকাউন্ট লগআউট করুন': 'Logout Account',
  'অর্ডার ও শপ নোটিফিকেশন': 'Order & Shop Notifications',

  // Categories
  'জুতা': 'Shoes',
  'পাঞ্জাবি': 'Panjabi',
  'থ্রি পিস': 'Three Piece',
  'ক্যাটাগরি': 'Category',
  'ক্যাটাগরিসমূহ': 'Categories',
  'সব ক্যাটাগরি': 'All Categories',
  'প্রোডাক্টের ধরন': 'Product Type',
  'পছন্দের পণ্যসমূহ': 'Featured Products',
  'নতুন কালেকশন': 'New Collection',
  'জনপ্রিয় পণ্য': 'Popular Products',
  'আমাদের কালেকশন': 'Our Collection',
  'আমাদের কালেকশন ও যোগাযোগ': 'Our Collection & Contact',
  'সরাসরি যোগাযোগ': 'Direct Contact',
  'জুতা, পাঞ্জাবি ও থ্রি পিসের সকল ডিজাইন, সাইজ, রঙ ও স্টকের অবস্থা দেখুন':
    'Browse all designs, sizes, colors and stock status of Shoes, Panjabi and Three Piece',
  'পণ্যের মূল্য জানতে দোকানে সরাসরি আসুন বা ফোনে ও WhatsApp-এ যোগাযোগ করুন':
    'Visit our shop or contact us via Phone and WhatsApp for product prices',
  'এখনও কোনো স্টার (Featured) পণ্য নির্বাচন করা হয়নি': 'No featured products selected yet',
  'জুতার নাম, কোড, সাইজ বা রঙ দিয়ে খুঁজুন...': 'Search shoes by name, code, size or color...',
  'পাঞ্জাবির নাম, কোড, সাইজ বা রঙ দিয়ে খুঁজুন...': 'Search panjabi by name, code, size or color...',
  'থ্রি পিসের নাম, কোড, সাইজ বা রঙ দিয়ে খুঁজুন...': 'Search three piece by name, code, size or color...',
  'জুতা, পাঞ্জাবি বা থ্রি পিসের নাম, কোড, সাইজ বা রঙ দিয়ে খুঁজুন...':
    'Search shoes, panjabi or three piece by name, code, size or color...',
  'অন্য নাম, কোড বা ফিল্টার দিয়ে খুঁজে দেখুন': 'Try searching with a different name, code or filter',
  'কোনো পণ্য পাওয়া যায়নি': 'No products found',

  // Product Cards & Stock
  'স্টকে আছে': 'In Stock',
  'শুধু স্টকে আছে': 'In Stock Only',
  'বর্তমানে স্টক শেষ': 'Currently Out of Stock',
  'স্টক শেষ': 'Out of Stock',
  'শেষ': 'Out',
  'স্টক': 'Stock',
  'স্টকে উপলব্ধ': 'Available in Stock',
  'উইশলিস্ট থেকে সরান': 'Remove from Wishlist',
  'উইশলিস্টে যোগ করুন': 'Add to Wishlist',
  'কার্টে যোগ করুন': 'Add to Cart',
  'কার্টে যোগ হয়েছে': 'Added to Cart',
  'পণ্যটি সফলভাবে কার্টে যুক্ত হয়েছে!': 'Product added to cart successfully!',
  'পণ্যটির পরিমাণ কার্টে বাড়ানো হয়েছে!': 'Product quantity increased in cart!',
  'কার্ট থেকে সরান': 'Remove from Cart',
  'কার্ট খালি করুন': 'Clear Cart',
  'আপনার কার্ট খালি': 'Your cart is empty',
  'কার্টে কোনো পণ্য নেই': 'No items in your cart',
  'দাম আলোচনা সাপেক্ষে': 'Price Negotiable',
  'অর্ডার করুন': 'Order Now',
  'অর্ডার রিকোয়েস্ট': 'Order Request',
  'অর্ডার রিকোয়েস্ট করুন': 'Request Order',
  'আমার অর্ডার দেখুন': 'View My Orders',
  'অর্ডার ট্র্যাক করুন': 'Track Order',
  'অর্ডার কনফার্ম করুন': 'Confirm Order',
  'পছন্দসই সাইজ ও রঙ নির্বাচন করুন': 'Select preferred size and color',
  'সাইজ নির্বাচন করুন': 'Select Size',
  'রঙ নির্বাচন করুন': 'Select Color',
  'স্টক সীমিত': 'Limited Stock',
  'অবশিষ্ট': 'remaining',
  'পণ্যের বিবরণ': 'Product Details',
  'পণ্যের নাম': 'Product Name',
  'পণ্যের নাম *': 'Product Name *',
  'পণ্য বাছাই করুন (Select Product)': 'Select Product',
  'কমপক্ষে একটি পণ্য যোগ করুন': 'Please add at least one product',
  'কমপক্ষে একটি পণ্য থাকতে হবে': 'At least one product is required',
  'পণ্যটি আর পাওয়া যাচ্ছে না': 'This product is no longer available',
  'এই পণ্যটি বর্তমানে বন্ধ রয়েছে': 'This product is currently unavailable',
  'দুঃখিত, এই পণ্যটি বর্তমানে বন্ধ বা অনুপলব্ধ রয়েছে':
    'Sorry, this product is currently paused or unavailable',
  'এই পণ্যের নির্ধারিত মূল্য এখন পরিবর্তন হয়েছে':
    'The price of this product has changed',
  'পণ্যের পরিমাণ ১ থেকে ১০০ এর মধ্যে হতে হবে':
    'Product quantity must be between 1 and 100',
  'নতুন অর্ডার রিকোয়েস্ট এসেছে': 'New order request received',

  // Cart & Checkout
  'আমার শপিং কার্ট': 'My Shopping Cart',
  'কার্টে থাকা পণ্যসমূহ': 'Items in Cart',
  'কার্টের সারসংক্ষেপ': 'Cart Summary',
  'ডেলিভারি চার্জ': 'Delivery Charge',
  'ডেলিভারি এলাকা': 'Delivery Area',
  'ডেলিভারি তথ্য': 'Delivery Details',
  'ডেলিভারি ঠিকানা': 'Delivery Address',
  'সম্পূর্ণ ঠিকানা': 'Full Address',
  'সম্পূর্ণ ঠিকানা *': 'Full Address *',
  'পেমেন্ট পদ্ধতি': 'Payment Method',
  'পেমেন্ট তথ্য': 'Payment Information',
  'প্রোমো কোড': 'Promo Code',
  'ভাউচার কোড': 'Voucher Code',
  'ভাউচার ছাড়': 'Voucher Discount',
  'প্রোমো ছাড়': 'Promo Discount',
  'প্রয়োগ করুন': 'Apply',
  'কেনাকাটা চালিয়ে যান': 'Continue Shopping',
  'চেকআউট করুন': 'Proceed to Checkout',
  'অর্ডার সাবমিট করুন': 'Submit Order',
  'অর্ডার প্লেস করুন': 'Place Order',
  'মোট পণ্যের দাম': 'Items Subtotal',
  'প্রদেয় মোট': 'Total Payable',
  'চূড়ান্ত মূল্য': 'Final Total',
  'মোট পিস': 'Total Quantity',
  'মোট আইটেম': 'Total Items',
  'অনুগ্রহ করে সাইজ নির্বাচন করুন': 'Please select a size',
  'অনুগ্রহ করে রঙ নির্বাচন করুন': 'Please select a color',
  'নির্বাচিত পণ্য': 'Selected Product',
  'ক্যাশ অন ডেলিভারি (COD)': 'Cash on Delivery (COD)',
  'ম্যানুয়াল পেমেন্ট': 'Manual Payment',
  'ট্রানজেকশন আইডি (TrxID)': 'Transaction ID (TrxID)',
  'প্রেরকের নম্বর': 'Sender Number',
  'পেমেন্ট নম্বর': 'Payment Number',
  'অর্ডার সফলভাবে সম্পন্ন হয়েছে!': 'Order placed successfully!',
  'অর্ডার সম্পন্ন হয়নি': 'Order could not be placed',
  'কার্ট থেকে অর্ডার': 'Cart Order',

  // Orders & Tracking
  'অর্ডার': 'Orders',
  'আমার অর্ডার': 'My Orders',
  'সকল অর্ডার': 'All Orders',
  'অর্ডার নম্বর': 'Order Number',
  'অর্ডার স্ট্যাটাস': 'Order Status',
  'অর্ডার তারিখ': 'Order Date',
  'অর্ডার ইতিহাস': 'Order History',
  'ইতিহাস লোড হচ্ছে...': 'Loading history...',
  'ইতিহাস লোড হচ্ছে': 'Loading history',
  'কোনো স্ট্যাটাস ইতিহাস নেই': 'No status history yet',
  'পেন্ডিং': 'Pending',
  'অপেক্ষমাণ': 'Pending',
  'প্রক্রিয়াধীন (Pending)': 'Pending',
  'অ্যাডমিন যাচাইয়ের অপেক্ষায়': 'Awaiting admin verification',
  'কনফার্মড': 'Confirmed',
  'নিশ্চিতকৃত': 'Confirmed',
  'প্রস্তুত করা হচ্ছে (Processing)': 'Processing',
  'ডেলিভারির জন্য প্রস্তুত': 'Ready for Delivery',
  'পাঠানো হয়েছে': 'Shipped',
  'কুরিয়ারে পাঠানো হয়েছে': 'Sent to Courier',
  'ডেলিভারি সম্পন্ন': 'Delivered',
  'সম্পন্ন': 'Completed',
  'সম্পন্ন (Refunded)': 'Refunded',
  'প্রত্যাখ্যাত': 'Rejected',
  'বাতিলের কারণ': 'Cancellation Reason',
  'প্রত্যাখ্যানের কারণ': 'Rejection Reason',
  'রিটার্নের কারণ নির্বাচন করুন': 'Select a return reason',
  'রিটার্ন প্রত্যাখ্যানের কারণ লিখুন': 'Enter return rejection reason',
  'অর্ডার বাতিল করা হয়েছে': 'Order has been cancelled',
  'অর্ডার বাতিল করা যায়নি': 'Could not cancel order',
  'আপনি শুধুমাত্র নিজের অর্ডার বাতিল করতে পারবেন':
    'You can only cancel your own orders',
  'অর্ডারটি কুরিয়ারে পাঠানো হয়ে যাওয়ায় এখন সাধারণভাবে বাতিল করা যাবে না':
    'This order has already been dispatched to courier and cannot be cancelled normally',
  'আমাদের কুরিয়ার প্রতিনিধি আপনার ঠিকানা থেকে পণ্য সংগ্রহ করবেন':
    'Our courier representative will collect the product from your address',
  'দোকান থেকে চূড়ান্ত দাম ও ডেলিভারি চার্জ নির্ধারণ করে পাঠানো হবে':
    'Final price and delivery charge will be confirmed and sent by the shop',
  'রিটার্ন': 'Return',
  'রিটার্ন রিকোয়েস্ট': 'Return Request',
  'রিফান্ড': 'Refund',
  'ডেলিভারি নিশ্চিত করুন': 'Confirm Delivery',
  'রিভিউ দিন': 'Write a Review',

  // Customer Profile Modal
  'আমার প্রোফাইল (Me)': 'My Profile (Me)',
  'কাস্টমার অ্যাকাউন্ট (Me)': 'Customer Account (Me)',
  'তথ্য আপডেট করলে ভবিষ্যতের অর্ডারে স্বয়ংক্রিয়ভাবে যুক্ত হবে':
    'Updated details will auto-fill on your future orders',
  'দ্রুত অর্ডার ও অটো-ফিল সুবিধার জন্য Sign Up বা Login করুন':
    'Sign Up or Login for fast checkout and auto-fill',
  'অর্ডার করার সময় নাম/নম্বর/ঠিকানা পরিবর্তন করলে তা':
    'If you edit name/phone/address while ordering, it applies to',
  'শুধুমাত্র ওই একটি অর্ডারে': 'that single order only',
  'প্রযোজ্য হবে। মূল প্রোফাইল বদলাতে নিচ থেকে সেভ করুন।':
    '. Save below to update your main profile.',
  'কাস্টমারের নাম *': 'Customer Name *',
  'কাস্টমারের নাম': 'Customer Name',
  'কাস্টমারের তথ্য': 'Customer Details',
  'আপনার পূর্ণ নাম': 'Your full name',
  'জেলা': 'District',
  'উপজেলা / থানা': 'Upazila / Thana',
  'উপজেলা': 'Upazila',
  'গ্রাম / এলাকা': 'Village / Area',
  'গ্রাম / রোড / এলাকা': 'Village / Road / Area',
  'বাসা/হোল্ডিং, এলাকা, থানা, জেলা': 'House/Holding, Area, Thana, District',
  'প্রোফাইল থেকে লগআউট': 'Logout from Profile',
  'পাসওয়ার্ড / PIN * (কমপক্ষে ৪ অক্ষর)': 'Password / PIN * (min 4 characters)',
  'পাসওয়ার্ড / PIN *': 'Password / PIN *',
  'নিজের নিরাপদ PIN / পাসওয়ার্ড দিন': 'Enter your secure PIN / password',
  'Sign Up-এ দেওয়া PIN / পাসওয়ার্ড': 'PIN / password used during Sign Up',
  'কোনো OTP লাগবে না। আপনার তথ্য সুরক্ষিত রাখতে এটি এনক্রিপ্টেড অবস্থায় সংরক্ষিত থাকে।':
    'No OTP needed. Your information is stored securely with encryption.',
  'আপনার প্রোফাইল সফলভাবে তৈরি হয়েছে! এখন অর্ডার ফর্মে তথ্য স্বয়ংক্রিয়ভাবে পূরণ হবে।':
    'Your profile has been created! Order forms will now auto-fill your details.',
  'Sign Up সম্পন্ন করা যায়নি। অনুগ্রহ করে আবার চেষ্টা করুন।':
    'Could not complete Sign Up. Please try again.',
  'সফলভাবে Login সম্পন্ন হয়েছে!': 'Logged in successfully!',
  'Login করা যায়নি। মোবাইল নম্বর ও পাসওয়ার্ড/PIN যাচাই করুন।':
    'Could not login. Please check your mobile number and password/PIN.',
  'প্রোফাইল সফলভাবে আপডেট হয়েছে! পরবর্তী সব অর্ডারে নতুন তথ্য স্বয়ংক্রিয়ভাবে পূরণ হবে (আগের অর্ডারগুলো অপরিবর্তিত থাকবে)।':
    'Profile updated successfully! Future orders will auto-fill the new details (past orders remain unchanged).',
  'প্রোফাইল আপডেট করা যায়নি। অনুগ্রহ করে আবার চেষ্টা করুন।':
    'Could not update profile. Please try again.',
  'মোবাইল নম্বর বা পাসওয়ার্ড/PIN সঠিক নয়': 'Incorrect mobile number or password/PIN',
  'সঠিক ১১ সংখ্যার মোবাইল নম্বর দিন (যেমন: 017XXXXXXXX)':
    'Enter a valid 11-digit mobile number (e.g. 017XXXXXXXX)',
  'সঠিক ১১ সংখ্যার মোবাইল নম্বর দিন': 'Enter a valid 11-digit mobile number',

  // Notifications
  'নোটিফিকেশন': 'Notifications',
  'সব পড়া হয়েছে': 'All read',
  'সব পড়ুন': 'Mark all read',
  'ব্রাউজার অ্যালার্ট চালু আছে': 'Browser alerts are enabled',
  'ব্রাউজার নোটিফিকেশন ব্লক করা আছে': 'Browser notifications are blocked',
  'ইন-অ্যাপ রিয়েল-টাইম নোটিফিকেশন চালু': 'In-app real-time notifications enabled',
  'অ্যাপে রিয়েল-টাইম অ্যালার্ট পেতে অনুমতি দিন':
    'Allow permission to receive real-time alerts',
  'কোনো নোটিফিকেশন নেই': 'No notifications',
  'নতুন অর্ডার বা আপডেট এলে এখানে সাথে সাথে দেখতে পাবেন':
    'New orders and updates will appear here immediately',

  // Footer & Floating Support
  'ওয়েবসাইট ফুটার': 'Website Footer',
  'যোগাযোগ': 'Contact',
  'প্রয়োজনীয় লিংক': 'Useful Links',
  'নীতিমালা': 'Policies',
  'বর্তমানে কোনো যোগাযোগের মাধ্যম চালু নেই':
    'No contact channels are currently enabled',
  'সরাসরি চ্যাট শুরু করুন': 'Start Direct Chat',
  'সাপোর্ট': 'Support',
  'গ্রাহক সেবা': 'Customer Support',
  'কল করুন': 'Call Now',
  'হোয়াটসঅ্যাপ': 'WhatsApp',
  'মেসেঞ্জার': 'Messenger',

  // Admin Sidebar & Dashboard
  'ড্যাশবোর্ড': 'Dashboard',
  'নতুন বিল': 'New Invoice',
  'নতুন ইনভয়েস': 'New Invoice',
  'সকল ইনভয়েস': 'All Invoices',
  'ইনভয়েস': 'Invoice',
  'ইনভয়েস নং': 'Invoice No.',
  'ইনভয়েস পাওয়া যায়নি': 'Invoice not found',
  'ইনভয়েস খুঁজে পাওয়া যায়নি': 'Invoice not found',
  'ইনভয়েসটি খুঁজে পাওয়া যায়নি': 'Invoice not found',
  'ইনভয়েস তৈরি করা যায়নি': 'Could not create invoice',
  'ইনভয়েস বাতিল (VOID) করার অনুমতি শুধুমাত্র মালিকের (Owner) রয়েছে':
    'Only the Owner has permission to void (VOID) an invoice',
  'পণ্য/স্টক': 'Products / Stock',
  'পণ্য ও স্টক': 'Products & Stock',
  'ইনভেন্টরি': 'Inventory',
  'ক্রয়': 'Purchases',
  'ক্রয় হিসাব': 'Purchases',
  'কাস্টমার': 'Customers',
  'কাস্টমার তালিকা': 'Customer List',
  'বকেয়া আদায়': 'Due Collection',
  'বকেয়া আদায় (Due Collection)': 'Due Collection',
  'বাকি নেই': 'No Due',
  'লাভ-ক্ষতি খতিয়ান': 'Profit & Loss Ledger',
  'বিক্রয় ও মুনাফা': 'Sales & Profit',
  'দৈনিক রিপোর্ট': 'Daily Report',
  'আজকের হিসাব': "Today's Summary",
  'মাসিক রিপোর্ট': 'Monthly Report',
  'মাসভিত্তিক হিসাব': 'Monthly Summary',
  'হিসাব ও তথ্য': 'Accounts & Info',
  'স্টাফ ও অ্যাক্সেস নিয়ন্ত্রণ': 'Staff & Access Control',
  'স্টাফ ব্যবস্থাপনা': 'Staff Management',
  'ভাউচার ব্যবস্থাপনা': 'Voucher Management',
  'সেটিংস': 'Settings',
  'দোকান ও লোগো': 'Shop & Logo',
  'ব্যাকআপ ও রিস্টোর': 'Backup & Restore',
  'ডেটা সংরক্ষণ': 'Data Backup',
  'দোকানের লোগো সেট করুন': 'Set Shop Logo',
  'স্বাগতম': 'Welcome',
  'আপনার দোকানের সকল কার্যক্রম ও হিসাব পরিচালনা করুন':
    'Manage all operations and accounts of your shop',
  'দ্রুত ইনভয়েস তৈরি, স্টক দেখা ও পেমেন্ট গ্রহণ করুন':
    'Quickly create invoices, check stock and collect payments',
  'স্টক সংকট অ্যালার্ট': 'Low Stock Alert',
  'স্টক সংকট': 'Low Stock',
  'কম স্টক সতর্কতা': 'Low Stock Alert',
  'কম স্টক': 'Low Stock',
  'কম স্টকের পণ্য': 'Low Stock Products',
  'পণ্য ও স্টক খুলুন': 'Open Products & Stock',
  'সাম্প্রতিক ইনভয়েস': 'Recent Invoices',
  'সাম্প্রতিক ইনভয়েসসমূহ': 'Recent Invoices',
  'সব ইনভয়েস দেখুন': 'View All Invoices',
  'এখনও কোনো ইনভয়েস তৈরি হয়নি': 'No invoices created yet',
  'আপনার দোকানের প্রথম বিক্রয় ইনভয়েস তৈরি করে হিসাব শুরু করুন।':
    'Create your first sales invoice to start tracking accounts.',
  'নতুন ইনভয়েস তৈরি করুন': 'Create New Invoice',
  'পুরোনো ডিভাইস ডেটা পাওয়া গেছে': 'Previous device data found',
  'ক্লাউডে সিঙ্ক করুন': 'Sync to Cloud',
  'আপলোড হচ্ছে...': 'Uploading...',
  'ধন্যবাদ! আপনার আবার আসার আমন্ত্রণ রইল': 'Thank you! Please visit us again',

  // Reports & Due Collection
  'মোট বকেয়া ইনভয়েস': 'Total Due Invoices',
  'মোট পাওনা টাকা': 'Total Receivable',
  'কাস্টমারের নাম, মোবাইল বা ইনভয়েস নম্বর লিখুন':
    'Enter customer name, mobile or invoice number',
  'কোনো বকেয়া নেই!': 'No dues remaining!',
  'সকল সক্রিয় ইনভয়েসের টাকা সম্পূর্ণ আদায় হয়েছে':
    'All active invoices have been fully collected',
  'মোট বিল': 'Total Bill',
  'দৈনিক বিক্রয় ও আদায় রিপোর্ট': 'Daily Sales & Collection Report',
  'মোট ইনভয়েস বিক্রয়': 'Total Invoice Sales',
  'সক্রিয় চালান': 'Active Invoices',
  'ঐ তারিখে মোট আদায়': 'Total Collected on Date',
  'পুরনো বকেয়া আদায়সহ': 'Including past due collection',
  'ঐ তারিখের বিল থেকে বকেয়া': 'Due from Date Invoices',
  'অপরিশোধিত অংশ': 'Unpaid Portion',
  'বাতিলকৃত চালান (VOID)': 'Voided Invoices (VOID)',
  'মাধ্যম অনুযায়ী আদায়': 'Collection by Method',
  'এই তারিখে কোনো ইনভয়েস তৈরি হয়নি': 'No invoices created on this date',
  'বাতিল (VOID)': 'Void (VOID)',
  'এই তারিখে কোনো পেমেন্ট জমা হয়নি': 'No payments collected on this date',
  'মাসিক বিক্রয় রিপোর্ট': 'Monthly Sales Report',
  'মাসিক বিক্রয় ও আদায় রিপোর্ট': 'Monthly Sales & Collection Report',
  'মোট ইনভয়েস বিক্রয় (৳)': 'Total Invoice Sales (৳)',
  'সক্রিয় ইনভয়েস সংখ্যা': 'Active Invoice Count',
  'বাতিল ইনভয়েস সংখ্যা': 'Voided Invoice Count',
  'মাসে মোট আদায় (৳)': 'Monthly Total Collected (৳)',
  'মাসের ইনভয়েস থেকে বকেয়া (৳)': 'Due from Monthly Invoices (৳)',
  'দৈনিক সারসংক্ষেপ': 'Daily Summary',
  'ইনভয়েস সংখ্যা': 'Invoice Count',
  'মোট বিক্রয় (৳)': 'Total Sales (৳)',
  'মোট আদায় (৳)': 'Total Collected (৳)',
  'নতুন বকেয়া (৳)': 'New Due (৳)',
  'মাসিক ইনভয়েস তালিকা': 'Monthly Invoice List',
  'সর্বমোট (৳)': 'Grand Total (৳)',
  'জমা (৳)': 'Paid (৳)',
  'বকেয়া (৳)': 'Due (৳)',
  'মোট মাসিক বিক্রয়': 'Total Monthly Sales',
  'মাসে মোট আদায় (নগদ/ডিজিটাল)': 'Monthly Total Collected (Cash/Digital)',
  'মাসের ইনভয়েস থেকে বকেয়া': 'Due from Monthly Invoices',
  'সক্রিয় ইনভয়েস': 'Active Invoices',
  'বাতিলকৃত': 'Voided',
  'দৈনিক বিক্রয় ও আদায় বিবরণী': 'Daily Sales & Collection Breakdown',
  'বিক্রয়': 'Sales',
  'মোট আদায়': 'Total Collected',
  'মাসের মোট ইনভয়েস বিক্রয়': 'Monthly Total Invoice Sales',
  'সক্রিয় বিল': 'Active Bills',
  'অন্যান্য খরচ': 'Other Costs',
  'রিভার্সকৃত পেমেন্ট': 'Reversed Payment',

  // Settings Dashboard & Cards
  'পেমেন্ট সেটিংস': 'Payment Settings',
  'বিকাশ, নগদ, রকেট ও পেমেন্ট নম্বর': 'bKash, Nagad, Rocket & payment numbers',
  'ডেলিভারি চার্জ সেটিংস': 'Delivery Charge Settings',
  'এলাকাভিত্তিক ডেলিভারি চার্জ ও নিয়ম': 'Area-based delivery charges & rules',
  'স্লাইডার ব্যানার': 'Slider Banners',
  'হোমপেজ ব্যানার আপলোড ও SKU লিঙ্ক': 'Homepage banner upload & SKU links',
  'ফুটার সেটিংস': 'Footer Settings',
  'ফুটার তথ্য, লিংক, পলিসি ও সোশ্যাল': 'Footer info, links, policies & social',
  'সাপোর্ট সেটিংস': 'Support Settings',
  'ফ্লোটিং বাটন, কল, WhatsApp ও মেসেঞ্জার':
    'Floating button, Call, WhatsApp & Messenger',
  'ব্যবসার তথ্য': 'Business Information',
  'দোকানের নাম, লোগো, ফোন ও ঠিকানা': 'Shop name, logo, phone & address',
  'ইনভয়েস সেটিংস': 'Invoice Settings',
  'ইনভয়েস লোগো, নাম, প্রিফিক্স ও ফুটার': 'Invoice logo, name, prefix & footer',
  'পাবলিশ, লিঙ্ক ও অ্যাপ ইনস্টল': 'Publish, link & install app',
  'নিরাপত্তা ও ব্যাকআপ': 'Security & Backup',
  'অ্যাপ পিন লক ও ক্লাউড ব্যাকআপ': 'App PIN lock & cloud backup',
  'যেকোনো সেটিংস পরিবর্তন করতে সংশ্লিষ্ট কার্ডে ক্লিক করুন':
    'Click any card to edit its settings',
  'দোকানের লোগো': 'Shop Logo',
  'ব্যবসার লোগো আপলোড করুন': 'Upload Business Logo',
  'লোগো বাছাই করুন': 'Choose Logo',
  'দোকানের নাম': 'Shop Name',
  'মালিকের নাম': 'Owner Name',
  'দোকানের মোবাইল নম্বর': 'Shop Mobile Number',
  'আপনার দোকানের নম্বর লিখুন': 'Enter your shop phone number',
  'দোকানের ঠিকানা': 'Shop Address',
  'আপনার দোকানের পূর্ণ ঠিকানা লিখুন': 'Enter your shop full address',
  'লোগো আপলোড করা যায়নি': 'Could not upload logo',
  'ব্যবসার তথ্য সফলভাবে সংরক্ষিত হয়েছে': 'Business info saved successfully',
  'তথ্য সংরক্ষণ করা যায়নি': 'Could not save information',
  'ইনভয়েস সেটিংস সফলভাবে সংরক্ষিত হয়েছে': 'Invoice settings saved successfully',
  'ইনভয়েস সেটিংস সংরক্ষণ করা যায়নি': 'Could not save invoice settings',
  'নিরাপত্তা সেটিংস সফলভাবে সংরক্ষিত হয়েছে': 'Security settings saved successfully',
  'সেটিংস সেভ করা যায়নি': 'Could not save settings',
  'পিন লক অবশ্যই ৪ সংখ্যার (যেমন: 1234) হতে হবে':
    'PIN lock must be 4 digits (e.g. 1234)',
  'পিন লক চালু করতে ৪ সংখ্যার একটি নতুন পিন দিন':
    'Enter a new 4-digit PIN to enable PIN lock',
  'পেমেন্ট সেটিংস বর্তমানে উপলব্ধ নয়': 'Payment settings are currently unavailable',
  'ডেলিভারি সেটিংস বর্তমানে উপলব্ধ নয়': 'Delivery settings are currently unavailable',
  'স্লাইডার ব্যানার সেটিংস বর্তমানে উপলব্ধ নয়':
    'Slider banner settings are currently unavailable',
  'সেটিংস বর্তমানে উপলব্ধ নয়': 'Settings are currently unavailable',
  'ডিফল্ট ডেলিভারি চার্জ': 'Default Delivery Charge',

  // Errors & System messages
  'ইন্টারনেট সংযোগ পরীক্ষা করুন': 'Please check your internet connection',
  'সঠিক তথ্য দিন': 'Please enter valid information',
  'মোট বিক্রয় মূল্য ০ টাকার বেশি হতে হবে': 'Total sale amount must be greater than 0',
  'মোট বিক্রয় মূল্য ০ টাকার বেশি হতে হবে': 'Total sale amount must be greater than 0',
  'ডিসকাউন্ট মোট মূল্যের চেয়ে বেশি হতে পারবে না':
    'Discount cannot exceed total amount',
  'ডকুমেন্ট তালিকা লোড করা যায়নি': 'Could not load document list',
  'ডকুমেন্টের ডেটা পাওয়া যায়নি': 'Document data not found',
  'এলাকা বা জেলার নাম লিখুন': 'Enter area or district name',
  'অবৈধ ডেলিভারি এলাকা ID': 'Invalid delivery area ID',
  'অবৈধ ব্যানার ID': 'Invalid banner ID',
  'মোট পিসের সংখ্যা কমপক্ষে ১ হতে হবে': 'Total quantity must be at least 1',
  'ভাউচারের নাম/শিরোনাম লিখুন': 'Enter voucher title/name',
  'ডিসকাউন্টের পরিমাণ ০ এর বেশি হতে হবে': 'Discount amount must be greater than 0',
  'শতকরা ডিসকাউন্ট ১০০% এর বেশি হতে পারবে না':
    'Percentage discount cannot exceed 100%',
  'এই ভাউচারটির মেয়াদ শেষ হয়ে গেছে': 'This voucher has expired',
  'এই প্রোমো কোডটির মেয়াদ শেষ হয়ে গেছে': 'This promo code has expired',
  'পরবর্তী অর্ডারে এটি ব্যবহার করুন': 'Use this on your next order',
  'নিরাপত্তা যাচাইয়ে অর্ডারটি গ্রহণ করা যায়নি (permission-denied)':
    'Order could not be accepted due to security verification (permission-denied)',
  'পণ্যের মূল্য বা স্টক পরিবর্তন হয়ে থাকতে পারে—পেজটি রিফ্রেশ করে আবার চেষ্টা করুন':
    'Product price or stock may have changed — please refresh and try again',
  'দৈনিক ডাটাবেস সীমা শেষ হয়ে গেছে (quota-exceeded)':
    'Daily database quota exceeded (quota-exceeded)',
  'ইন্টারনেট সংযোগের সমস্যার কারণে অর্ডার সম্পন্ন হয়নি (offline)':
    'Order failed due to network issue (offline)',
  'সংযোগ যাচাই করে আবার চেষ্টা করুন': 'Check your connection and try again',
  'তথ্য ফরম্যাটে সমস্যা রয়েছে (invalid-argument)':
    'Invalid data format (invalid-argument)',
  'সব ঘর সঠিকভাবে পূরণ করে আবার চেষ্টা করুন':
    'Fill all fields accurately and try again',
  'একই সময়ে তথ্য আপডেট হওয়ায় অর্ডারটি সম্পন্ন হয়নি':
    'Order could not complete due to concurrent update',
  'অনুগ্রহ করে পেজটি রিফ্রেশ করুন': 'Please refresh the page',
  'অনুগ্রহ করে আমাদের সাথে যোগাযোগ করুন': 'Please contact us',
  'এই Gmail অ্যাকাউন্টটি অন্য একটি ডিভাইসে লগইন করা হয়েছে':
    'This Gmail account is logged in on another device',
  'লিংকটি যে Gmail-এ পাঠানো হয়েছিল, সঠিক সেই Gmail লিখুন':
    'Enter the exact Gmail address where the link was sent',
  'পেমেন্ট': 'Payment',
  'পণ্য': 'Product',
  'পণ্যসমূহ': 'Products',
  'অন্যান্য': 'Other',
  'নতুন': 'New',
  'সফল': 'Success',
  'ব্যর্থ': 'Failed',
  'খালি': 'Empty',
  'বন্ধ রয়েছে': 'Paused',
  'চলমান': 'Active',
  'নিষ্ক্রিয়': 'Inactive',
  'সক্রিয়': 'Active',
  'সংরক্ষিত': 'Saved',
  'আর্কাইভ': 'Archive',
  'রিস্টোর': 'Restore',
  'ব্যাকআপ': 'Backup',
  'বিন': 'Trash',
  'প্রয়োজন': 'Required',
  'ঐচ্ছিক': 'Optional',

  // Full-Screen Product Details Page
  'এই পণ্য সম্পর্কে বিস্তারিত জানতে': 'For more details about this product',
  'এই পণ্যের জন্য এখনো কোনো কাস্টমার রিভিউ দেওয়া হয়নি।': 'No customer reviews have been posted for this product yet.',
  'রিভিউ লোড হচ্ছে...': 'Loading reviews...',
  'রিভিউ লোড করা যায়নি।': 'Could not load reviews.',
  'অনুগ্রহ করে একটি সাইজ নির্বাচন করুন।': 'Please select a size.',
  'নির্বাচিত সাইজের জন্য একটি উপলব্ধ রঙ নির্বাচন করুন।': 'Please select an available color for the chosen size.',
  'নির্বাচিত ভ্যারিয়েন্টটি বর্তমানে স্টক শেষ।': 'The selected variant is currently out of stock.',
  'এই পণ্যের বিস্তারিত বিবরণ জানতে নিচের যোগাযোগ বাটনে ক্লিক করুন।': 'Tap the contact buttons below for full product details.',
  'আলোচনা সাপেক্ষে': 'Negotiable',
  'বড় করে দেখুন': 'View fullscreen',
  'জুম করুন': 'Zoom in',
  'জুম কমান': 'Zoom out',
  'আগের ছবি': 'Previous image',
  'পরের ছবি': 'Next image',

  // Full-Screen 2-Step Order Page
  'অর্ডার তথ্য': 'Order Details',
  'কাস্টমার তথ্য': 'Customer Information',
  'অর্ডার সামারি': 'Order Summary',
  'অর্ডার সম্পন্ন': 'Order Complete',
  'রিকোয়েস্ট সম্পন্ন': 'Request Complete',
  'ডেলিভারি এলাকা নির্বাচন করুন *': 'Select Delivery Area *',
  'ডেলিভারি নির্দেশনা / নোট (ঐচ্ছিক)': 'Delivery note (optional)',
  'ডেলিভারি বা দাম সংক্রান্ত কোনো নির্দেশনা': 'Any delivery or pricing note',
  'বাসা / হোল্ডিং / রোড নং, ল্যান্ডমার্ক (ঐচ্ছিক)': 'House / holding / road no., landmark (optional)',
  'আপনার পূর্ণ নাম লিখুন': 'Enter your full name',
  'ভাউচার / প্রোমো কোড': 'Voucher / Promo Code',
  'যেকোনো ১টি': 'One applies',
  'ভাউচার নির্বাচিত': 'Voucher selected',
  'প্রোমো কোড লিখুন': 'Enter promo code',
  'অগ্রিম পেমেন্ট ছাড়': 'Advance Payment Discount',
  'COD চার্জ': 'COD Charge',
  'হাতে পেয়ে': 'Pay on delivery',
  'এখন পাঠাবেন': 'Pay now',
  'মোট পাঠাবেন': 'Total payable',
  'পণ্য হাতে পেয়ে দিবেন': 'Due on delivery',
  'কপি': 'Copy',
  'চূড়ান্ত দাম দোকান থেকে জানানো হবে': 'Final price will be confirmed by shop',
  'জামালপুরের বাইরে': 'Outside Jamalpur',
  'দোকান থেকে সংগ্রহ': 'Store Pickup',
  'জেলা নির্বাচন করুন *': 'Select District *',
  'অনুগ্রহ করে একটি ডেলিভারি অপশন নির্বাচন করুন।': 'Please select a delivery option.',
  'বর্তমানে কোনো ডেলিভারি অপশন চালু নেই। অনুগ্রহ করে দোকানের সাথে যোগাযোগ করুন।': 'No delivery options are currently enabled. Please contact the shop.',
  'পেমেন্ট ও সামারি': 'Payment & Summary',
  'সংক্ষিপ্ত বিবরণ (Short Description)': 'Short Description',
  'বিস্তারিত বিবরণ (Long Description)': 'Long Description',
  'পণ্যের বিস্তারিত বিবরণ': 'Product Details',
  'আরও পণ্য দেখুন': 'More Products',
  'কাস্টমার রিভিউ': 'Customer Reviews',
  'পণ্য গ্রহণ নিশ্চিত করা প্রকৃত কাস্টমারদের মতামত': 'Verified feedback from confirmed deliveries',
  'আপনার রিভিউ লিখুন': 'Write a Review',
  'রিভিউ জমা দিন': 'Submit Review',
  'এখনো রিভিউ নেই': 'No reviews yet',
  'আপনার মূল্যবান রিভিউয়ের জন্য ধন্যবাদ!': 'Thank you for your valuable review!',
  'এই পণ্যের জন্য আপনার রিভিউ ইতিমধ্যে জমা রয়েছে। ধন্যবাদ!': 'You have already reviewed this product. Thank you!',
  'পণ্যের মান, ফিনিশিং ও আপনার অভিজ্ঞতা সম্পর্কে লিখুন...': 'Share your thoughts on quality, finish, and experience...',
  'কাস্টমার রিভিউ দেখুন': 'View customer reviews',
  'যোগ হচ্ছে...': 'Adding...',
  'জমা হচ্ছে...': 'Submitting...',
  'কোড:': 'Code:',
  'ডিসকাউন্ট ম্যানেজমেন্ট (Discount Price)': 'Discount Management',
  'চালু করলে Final Selling Price স্বয়ংক্রিয়ভাবে হিসাব হবে': 'Final selling price calculates automatically when enabled',
  'ডিসকাউন্ট চালু বা বন্ধ করুন': 'Toggle discount on or off',
  'স্বয়ংক্রিয় হিসাব দেখতে প্রথমে উপরে Regular Selling Price লিখুন।': 'Enter Regular Selling Price above to preview final price.',
  'ছাড়ের পরিমাণ কমান — Final Selling Price অবশ্যই ০ টাকার বেশি হতে হবে।': 'Reduce discount amount — final price must be above 0.',
  'প্রোডাক্টের স্বাভাবিক মূল বিক্রয়মূল্য। ফাঁকা রাখলে "দাম আলোচনা সাপেক্ষে" দেখাবে।': 'Normal selling price. Leave blank to show Price on Request.',
};

/**
 * Regex template rules for dynamic strings containing numbers, prices, codes, etc.
 */
const REGEX_RULES: Array<[RegExp, string | ((...args: string[]) => string)]> = [
  [/^পণ্য #([০-৯\d]+)$/, (_, n) => `Item #${bnDigitsToEn(n)}`],
  [/^মোট ([০-৯\d]+)\s*টি পণ্য$/, (_, n) => `Total ${bnDigitsToEn(n)} products`],
  [/^([০-৯\d]+)\s*টি প্রোডাক্ট/, (_, n) => `${bnDigitsToEn(n)} products`],
  [/^([০-৯\d]+)\s*টি অপঠিত নোটিফিকেশন$/, (_, n) => `${bnDigitsToEn(n)} unread notifications`],
  [/^([০-৯\d]+)\s*টি নম্বর উপলব্ধ$/, (_, n) => `${bnDigitsToEn(n)} numbers available`],
  [/^([০-৯\d]+)\s*টি ইমেইল উপলব্ধ$/, (_, n) => `${bnDigitsToEn(n)} emails available`],
  [/^([০-৯\d]+)\s*টি বিলে বাকি$/, (_, n) => `${bnDigitsToEn(n)} invoices due`],
  [/^([০-৯\d]+)\s*ঘণ্টা বাকি$/, (_, n) => `${bnDigitsToEn(n)} hrs left`],
  [/^([০-৯\d]+)\s*মিনিট বাকি$/, (_, n) => `${bnDigitsToEn(n)} mins left`],
  [/^প্রোফাইল:\s*(.+)$/, (_, name) => `Profile: ${name}`],
  [/^বকেয়া\s*৳\s*([০-৯\d.,]+)$/, (_, n) => `Due ৳${bnDigitsToEn(n)}`],
  [/^বকেয়া\s*৳\s*([০-৯\d.,]+)$/, (_, n) => `Due ৳${bnDigitsToEn(n)}`],
  [/^ডেলিভারি চার্জ:\s*৳\s*([০-৯\d.,]+)$/, (_, n) => `Delivery Charge: ৳${bnDigitsToEn(n)}`],
  [/^পেমেন্ট\s*\(৳\s*([০-৯\d.,]+)\)$/, (_, n) => `Payment (৳${bnDigitsToEn(n)})`],
  [/^স্টকে\s*([০-৯\d]+)\s*টি$/, (_, n) => `${bnDigitsToEn(n)} in stock`],
  [/^স্টকে\s*([০-৯\d]+)$/, (_, n) => `In Stock: ${bnDigitsToEn(n)}`],
  [/^অর্ডার বাতিল হয়েছে\s*\((.+)\)$/, (_, r) => `Order cancelled (${r})`],
  [/^ঐ তারিখের ইনভয়েস\s*\((.+)\)$/, (_, n) => `Invoices on Date (${bnDigitsToEn(n)})`],
  [/^ঐ তারিখের পেমেন্ট আদায়\s*\((.+)\)$/, (_, n) => `Payments Collected on Date (${bnDigitsToEn(n)})`],
  [/^(.+)\s*এর পেমেন্ট সফলভাবে যুক্ত হয়েছে$/, (_, x) => `Payment for ${x} added successfully`],
  [/^(.+)\s*এর বেশি টাকা নেওয়া যাবে না$/, (_, x) => `Cannot collect more than ${x}`],
  [/^(.+)\s*এ ফিরুন$/, (_, x) => `Back to ${x}`],
];

/**
 * Safe multi-word / distinct UI phrases for fallback translation of composite strings.
 * Sorted longest-first so longer phrases always match before shorter parts.
 */
const PHRASE_ENTRIES = ([
  ['ব্যবসার তথ্য সফলভাবে সংরক্ষিত হয়েছে', 'Business info saved successfully'],
  ['ইনভয়েস সেটিংস সফলভাবে সংরক্ষিত হয়েছে', 'Invoice settings saved successfully'],
  ['নিরাপত্তা সেটিংস সফলভাবে সংরক্ষিত হয়েছে', 'Security settings saved successfully'],
  ['সফলভাবে সংরক্ষিত হয়েছে', 'saved successfully'],
  ['সফলভাবে আপডেট হয়েছে', 'updated successfully'],
  ['সফলভাবে যুক্ত হয়েছে', 'added successfully'],
  ['সফলভাবে তৈরি হয়েছে', 'created successfully'],
  ['সফলভাবে সম্পন্ন হয়েছে', 'completed successfully'],
  ['সফলভাবে মুছে ফেলা হয়েছে', 'deleted successfully'],
  ['সংরক্ষণ করা যায়নি', 'could not be saved'],
  ['আপডেট করা যায়নি', 'could not be updated'],
  ['লোড করা যায়নি', 'could not be loaded'],
  ['তৈরি করা যায়নি', 'could not be created'],
  ['পাওয়া যায়নি', 'not found'],
  ['বর্তমানে বন্ধ রয়েছে', 'currently paused'],
  ['বর্তমানে উপলব্ধ নয়', 'currently unavailable'],
  ['অনুগ্রহ করে আবার চেষ্টা করুন', 'please try again'],
  ['ক্লাউডে সিঙ্ক হয়েছে', 'synced to cloud'],
  ['ক্লাউডে সিঙ্ক করুন', 'Sync to Cloud'],
  ['মোট বিক্রয় মূল্য', 'Total Selling Price'],
  ['মোট ক্রয় মূল্য', 'Total Purchase Price'],
  ['মোট বকেয়া ইনভয়েস', 'Total Due Invoices'],
  ['ক্যাশ অন ডেলিভারি', 'Cash on Delivery'],
  ['ডেলিভারি চার্জ', 'Delivery Charge'],
  ['ডেলিভারি ঠিকানা', 'Delivery Address'],
  ['ডেলিভারি এলাকা', 'Delivery Area'],
  ['অর্ডার রিকোয়েস্ট', 'Order Request'],
  ['অর্ডার ট্র্যাকিং', 'Order Tracking'],
  ['অর্ডার কনফার্ম', 'Confirm Order'],
  ['অর্ডার স্ট্যাটাস', 'Order Status'],
  ['অর্ডার বাতিল', 'Cancel Order'],
  ['পেমেন্ট পদ্ধতি', 'Payment Method'],
  ['পেমেন্ট সেটিংস', 'Payment Settings'],
  ['শপিং কার্ট', 'Shopping Cart'],
  ['কার্টে যোগ করুন', 'Add to Cart'],
  ['কার্ট থেকে', 'from cart'],
  ['উইশলিস্ট থেকে সরান', 'Remove from Wishlist'],
  ['উইশলিস্টে যোগ করুন', 'Add to Wishlist'],
  ['পণ্য তালিকা', 'Products'],
  ['কাস্টমারের নাম', 'Customer Name'],
  ['মোবাইল নম্বর', 'Mobile Number'],
  ['সম্পূর্ণ ঠিকানা', 'Full Address'],
  ['বিক্রয়মূল্য', 'Selling Price'],
  ['ক্রয়মূল্য', 'Purchase Price'],
  ['বকেয়া আদায়', 'Due Collection'],
  ['দৈনিক রিপোর্ট', 'Daily Report'],
  ['মাসিক রিপোর্ট', 'Monthly Report'],
  ['লাভ-ক্ষতি খতিয়ান', 'Profit & Loss Ledger'],
  ['ব্যাকআপ ও রিস্টোর', 'Backup & Restore'],
  ['ইনভয়েস নং', 'Invoice No.'],
  ['ইনভয়েস', 'Invoice'],
  ['প্রোমো কোড', 'Promo Code'],
  ['ভাউচার ছাড়', 'Voucher Discount'],
  ['প্রোমো ছাড়', 'Promo Discount'],
  ['স্টকে আছে', 'In Stock'],
  ['স্টক শেষ', 'Out of Stock'],
  ['কম স্টক সতর্কতা', 'Low Stock Alert'],
  ['কম স্টকের পণ্য', 'Low Stock Products'],
  ['কম স্টক', 'Low Stock'],
  ['সাম্প্রতিক ইনভয়েসসমূহ', 'Recent Invoices'],
  ['সাম্প্রতিক ইনভয়েস', 'Recent Invoices'],
  ['টি ইনভয়েসের তালিকা ও বিস্তারিত দেখুন', ' invoices — view list & details'],
  ['টি পণ্যের স্টক কম', ' products low on stock'],
  ['টি বাকি', ' left'],
  ['নোটিফিকেশন', 'Notifications'],
  ['থ্রি পিস', 'Three Piece'],
  ['পাঞ্জাবি', 'Panjabi'],
  ['ব্যাপারী শপ', 'BAPARI SHOP'],
  ['ব্যাপারী ফ্যাশন', 'Bapari Fashion'],
  ['ব্যাপারী', 'Bapari'],
  ['বিকাশ', 'bKash'],
  ['নগদ', 'Nagad'],
  ['রকেট', 'Rocket'],
  ['উপায়', 'Upay'],
  ['ট্যাপ', 'Tap'],
  ['ডিসকাউন্ট', 'Discount'],
  ['পরিমাণ', 'Quantity'],
  ['ক্যাটাগরি', 'Category'],
  ['কাস্টমার', 'Customer'],
  ['স্ট্যাটাস', 'Status'],
  ['সেটিংস', 'Settings'],
  ['ড্যাশবোর্ড', 'Dashboard'],
  ['রিপোর্ট', 'Report'],
  ['পেমেন্ট', 'Payment'],
  ['অর্ডার', 'Order'],
  ['ভাউচার', 'Voucher'],
  ['প্রোফাইল', 'Profile'],
  ['লগআউট', 'Logout'],
  ['লগইন', 'Login'],
  ['বাতিল', 'Cancel'],
  ['সংরক্ষণ', 'Save'],
  ['আপডেট', 'Update'],
  ['সম্পন্ন', 'Completed'],
  ['বকেয়া', 'Due'],
  ['বকেয়া', 'Due'],
  ['মোট', 'Total'],
  ['টাকা', 'Tk'],
  ['জুতা', 'Shoes'],
  ['ঢাকা', 'Dhaka'],
  ['বাংলাদেশ', 'Bangladesh'],
  ['পিস', 'pcs'],
  ['টি', ''],
] as Array<[string, string]>).sort((a, b) => b[0].length - a[0].length);

const BN_CHAR_RANGE = /[\u0980-\u09FF]/;
const BN_WORD_CHAR = /[\u0980-\u09FF\u09BE-\u09D7]/;

/** Normalize decomposed Bengali nukta chars (য়/ড়/ঢ়) to match dictionary reliably */
function normalizeBn(input: string): string {
  return input
    .normalize('NFC')
    .replace(/\u09AF\u09BC/g, '\u09DF')
    .replace(/\u09A1\u09BC/g, '\u09DC')
    .replace(/\u09A2\u09BC/g, '\u09DD');
}

const NORMALIZED_EXACT_MAP = new Map<string, string>();
for (const [k, v] of Object.entries(EXACT_BN_TO_EN)) {
  NORMALIZED_EXACT_MAP.set(normalizeBn(k), v);
}

const NORMALIZED_PHRASES: Array<[string, string]> = PHRASE_ENTRIES.map(
  ([bn, en]): [string, string] => [normalizeBn(bn), en]
).sort((a, b) => b[0].length - a[0].length);

function replacePhraseSafe(input: string, phrase: string, replacement: string): string {
  if (!input.includes(phrase)) return input;
  let result = '';
  let idx = 0;
  while (idx < input.length) {
    const pos = input.indexOf(phrase, idx);
    if (pos === -1) {
      result += input.slice(idx);
      break;
    }
    const before = pos > 0 ? input[pos - 1] : '';
    const after = pos + phrase.length < input.length ? input[pos + phrase.length] : '';
    const boundaryOk =
      (phrase.length >= 4 && phrase.includes(' ')) ||
      (!BN_WORD_CHAR.test(before) && !BN_WORD_CHAR.test(after));
    if (boundaryOk) {
      result += input.slice(idx, pos) + replacement;
      idx = pos + phrase.length;
    } else {
      result += input.slice(idx, pos + phrase.length);
      idx = pos + phrase.length;
    }
  }
  return result;
}

export function translateBnToEn(raw: string): string {
  if (!raw || !BN_CHAR_RANGE.test(raw)) return raw;

  const leading = raw.match(/^\s*/)?.[0] ?? '';
  const trailing = raw.match(/\s*$/)?.[0] ?? '';
  const trimmed = normalizeBn(raw.trim());
  if (!trimmed) return raw;

  // Tier 1: Exact match
  const exact = NORMALIZED_EXACT_MAP.get(trimmed);
  if (exact !== undefined) {
    return leading + exact + trailing;
  }

  // Tier 1b: Exact match stripping trailing punctuation
  const punctMatch = trimmed.match(/^(.+?)([.,:;!?]+)$/);
  if (punctMatch) {
    const [, core, punct] = punctMatch;
    const coreExact = NORMALIZED_EXACT_MAP.get(core.trim());
    if (coreExact !== undefined) {
      return leading + coreExact + punct + trailing;
    }
  }

  // Tier 2: Regex dynamic templates
  for (const [pattern, repl] of REGEX_RULES) {
    if (pattern.test(trimmed)) {
      const out = trimmed.replace(pattern, repl as (...args: string[]) => string);
      return leading + bnDigitsToEn(out) + trailing;
    }
  }

  // Tier 3: Safe longest-first phrase replacement + numeral normalization
  let out = trimmed;
  for (const [bn, en] of NORMALIZED_PHRASES) {
    if (out.includes(bn)) {
      out = replacePhraseSafe(out, bn, en);
    }
  }
  out = bnDigitsToEn(out).replace(/\s{2,}/g, ' ').trim();
  return leading + out + trailing;
}

/**
 * Exact reverse dictionary (English -> Bengali) for UI labels authored in English
 * (e.g. Settings menu titles, Theme/Login Customization labels, Admin nav labels).
 * Brand names ("BAPARI SHOP"), emails, phones, SKUs, and user data are never altered.
 */
export const EXACT_EN_TO_BN: Record<string, string> = {
  // Navigation & Core Panel Labels
  'Home': 'হোম',
  'Dashboard': 'ড্যাশবোর্ড',
  'Shop': 'শপ',
  'Categories': 'ক্যাটাগরি',
  'Category': 'ক্যাটাগরি',
  'Products': 'পণ্যসমূহ',
  'Product': 'পণ্য',
  'Add Product': 'নতুন পণ্য যোগ করুন',
  'Edit Product': 'পণ্য সম্পাদনা',
  'Orders': 'অর্ডারসমূহ',
  'Order': 'অর্ডার',
  'Order Requests': 'অর্ডার রিকোয়েস্ট',
  'New Invoice': 'নতুন ইনভয়েস',
  'Invoice': 'ইনভয়েস',
  'Invoices': 'ইনভয়েসসমূহ',
  'Customers': 'কাস্টমার',
  'Customer': 'কাস্টমার',
  'Customer Panel': 'কাস্টমার প্যানেল',
  'Admin Panel': 'অ্যাডমিন প্যানেল',
  'Admin': 'অ্যাডমিন',
  'Reports': 'রিপোর্ট',
  'Report': 'রিপোর্ট',
  'Settings': 'সেটিংস',
  'Profile': 'প্রোফাইল',
  'My Profile': 'আমার প্রোফাইল',
  'My Orders': 'আমার অর্ডার',
  'Cart': 'কার্ট',
  'Wishlist': 'উইশলিস্ট',
  'Checkout': 'চেকআউট',
  'Track Order': 'অর্ডার ট্র্যাক',
  'Contact': 'যোগাযোগ',
  'Support': 'সাপোর্ট',
  'Menu': 'মেনু',
  'Notifications': 'নোটিফিকেশন',
  'Notification': 'নোটিফিকেশন',
  'Overview': 'ওভারভিউ',
  'Inventory': 'ইনভেন্টরি',
  'Stock': 'স্টক',
  'Sales': 'বিক্রি',
  'Expenses': 'খরচ',
  'Expense': 'খরচ',
  'Due': 'বকেয়া',
  'Dues': 'বকেয়া',
  'Backup': 'ব্যাকআপ',
  'Security': 'নিরাপত্তা',

  // Settings Menu & Sub-screens
  'Theme Customization': 'থিম কাস্টমাইজেশন',
  'Payment Settings': 'পেমেন্ট সেটিংস',
  'Delivery Settings': 'ডেলিভারি সেটিংস',
  'Slider Banner': 'স্লাইডার ব্যানার',
  'Welcome Popup': 'ওয়েলকাম পপআপ',
  'Category Settings': 'ক্যাটাগরি সেটিংস',
  'Footer Settings': 'ফুটার সেটিংস',
  'Floating Support Settings': 'ফ্লোটিং সাপোর্ট সেটিংস',
  'Business Information': 'ব্যবসায়িক তথ্য',
  'Invoice Settings': 'ইনভয়েস সেটিংস',
  'Website Settings': 'ওয়েবসাইট সেটিংস',
  'Other Settings': 'অন্যান্য সেটিংস',
  'Appearance & Language': 'থিম ও ভাষা',
  'Appearance': 'থিম ও প্রদর্শন',
  'Language': 'ভাষা',
  'Dark Mode': 'ডার্ক মোড',
  'Light Mode': 'লাইট মোড',
  'Dark theme active': 'ডার্ক থিম চালু আছে',
  'Light theme active': 'লাইট থিম চালু আছে',
  'Login Page': 'লগইন পেজ',
  'Login Page Background': 'লগইন পেজ ব্যাকগ্রাউন্ড',
  'Login Page Background Customization': 'লগইন পেজ ব্যাকগ্রাউন্ড কাস্টমাইজেশন',
  'Background Image Upload': 'ব্যাকগ্রাউন্ড ছবি আপলোড',
  'Background Image': 'ব্যাকগ্রাউন্ড ছবি',
  'Desktop': 'ডেস্কটপ',
  'Mobile': 'মোবাইল',
  'Desktop Background': 'ডেস্কটপ ব্যাকগ্রাউন্ড',
  'Mobile Background': 'মোবাইল ব্যাকগ্রাউন্ড',
  'Upload': 'আপলোড',
  'Upload Image': 'ছবি আপলোড করুন',
  'Replace': 'পরিবর্তন করুন',
  'Replace Image': 'ছবি পরিবর্তন করুন',
  'Remove': 'মুছে ফেলুন',
  'Remove Image': 'ছবি মুছে ফেলুন',
  'Blur Level': 'ব্লার লেভেল',
  'Blur Effect': 'ব্লার ইফেক্ট',
  'Overlay Opacity': 'ওভারলে ওপাসিটি',
  'Overlay Tone': 'ওভারলে টোন',
  'Soft Gradient': 'সফট গ্রেডিয়েন্ট',
  'Gradient Strength': 'গ্রেডিয়েন্ট তীব্রতা',
  'Card Background': 'কার্ড ব্যাকগ্রাউন্ড',
  'Card Opacity': 'কার্ড ওপাসিটি',
  'Button Color': 'বাটন কালার',
  'Button Text Color': 'বাটন টেক্সট কালার',
  'Border Color': 'বর্ডার কালার',
  'Input Background': 'ইনপুট ব্যাকগ্রাউন্ড',
  'Logo Background': 'লোগো ব্যাকগ্রাউন্ড',
  'Page Background': 'পেজ ব্যাকগ্রাউন্ড',
  'Reset Default': 'ডিফল্ট রিসেট',
  'Reset to Default': 'ডিফল্টে রিসেট করুন',
  'Reset': 'রিসেট',
  'Live Preview': 'লাইভ প্রিভিউ',
  'Preset Themes': 'প্রিসেট থিম',
  'Custom Colors': 'কাস্টম কালার',
  'Apply Preset': 'প্রিসেট প্রয়োগ করুন',
  'Live App Shell Preview': 'লাইভ অ্যাপ প্রিভিউ',

  // Common Buttons & Actions
  'Save': 'সংরক্ষণ করুন',
  'Save Changes': 'পরিবর্তন সেভ করুন',
  'Saving...': 'সংরক্ষণ হচ্ছে...',
  'Saved': 'সংরক্ষিত হয়েছে',
  'Cancel': 'বাতিল করুন',
  'Close': 'বন্ধ করুন',
  'Open': 'খুলুন',
  'Edit': 'সম্পাদনা',
  'Delete': 'মুছে ফেলুন',
  'Add': 'যোগ করুন',
  'Add New': 'নতুন যোগ করুন',
  'Update': 'আপডেট করুন',
  'Confirm': 'নিশ্চিত করুন',
  'Done': 'সম্পন্ন',
  'OK': 'ঠিক আছে',
  'Yes': 'হ্যাঁ',
  'No': 'না',
  'Back': 'পিছনে যান',
  'Next': 'পরবর্তী',
  'Previous': 'পূর্ববর্তী',
  'Search': 'খুঁজুন',
  'Filter': 'ফিল্টার',
  'Clear': 'মুছুন',
  'Refresh': 'রিফ্রেশ করুন',
  'Print': 'প্রিন্ট করুন',
  'Download': 'ডাউনলোড করুন',
  'Share': 'শেয়ার করুন',
  'Copy': 'কপি করুন',
  'Copied': 'কপি হয়েছে',
  'View': 'দেখুন',
  'View All': 'সব দেখুন',
  'See More': 'আরও দেখুন',
  'Select': 'নির্বাচন করুন',
  'Select All': 'সব সিলেক্ট',
  'Enable': 'চালু করুন',
  'Disable': 'বন্ধ করুন',
  'Enabled': 'চালু আছে',
  'Disabled': 'বন্ধ আছে',
  'Active': 'সক্রিয়',
  'Inactive': 'নিষ্ক্রিয়',
  'Login': 'লগইন',
  'Log In': 'লগইন করুন',
  'Sign In': 'সাইন ইন',
  'Sign in': 'সাইন ইন',
  'Signup': 'সাইন আপ',
  'Sign Up': 'সাইন আপ',
  'Logout': 'লগআউট',
  'Log Out': 'লগআউট',
  'Sign Out': 'সাইন আউট',
  'Add to Cart': 'কার্টে যোগ করুন',
  'Buy Now': 'এখনই অর্ডার করুন',
  'Order Now': 'অর্ডার করুন',
  'Place Order': 'অর্ডার নিশ্চিত করুন',
  'Try Again': 'পুনরায় চেষ্টা করুন',
  'Loading...': 'লোড হচ্ছে...',

  // E-commerce & Status Words
  'All': 'সব',
  'Pending': 'অপেক্ষমাণ',
  'Confirmed': 'নিশ্চিত',
  'Processing': 'প্রসেসিং',
  'Shipped': 'পাঠানো হয়েছে',
  'Delivered': 'ডেলিভারি সম্পন্ন',
  'Completed': 'সম্পন্ন',
  'Cancelled': 'বাতিল',
  'Paid': 'পরিশোধিত',
  'Unpaid': 'অপরিশোধিত',
  'Partial': 'আংশিক পরিশোধিত',
  'In Stock': 'স্টকে আছে',
  'Out of Stock': 'স্টক শেষ',
  'Low Stock': 'কম স্টক',
  'Price': 'দাম',
  'Total': 'মোট',
  'Subtotal': 'সাবটোটাল',
  'Discount': 'ডিসকাউন্ট',
  'Delivery Charge': 'ডেলিভারি চার্জ',
  'Quantity': 'পরিমাণ',
  'Size': 'সাইজ',
  'Color': 'রং',
  'Description': 'বিবরণ',
  'Address': 'ঠিকানা',
  'Phone': 'ফোন',
  'Email': 'ইমেইল',
  'Name': 'নাম',
  'Date': 'তারিখ',
  'Time': 'সময়',
  'Status': 'স্ট্যাটাস',
  'Note': 'নোট',
  'Notes': 'নোটসমূহ',
  'Payment': 'পেমেন্ট',
  'Payment Method': 'পেমেন্ট পদ্ধতি',
  'Cash on Delivery': 'ক্যাশ অন ডেলিভারি',
  'Free': 'ফ্রি',
  'New': 'নতুন',
  'Sale': 'সেল',
  'Featured': 'ফিচার্ড',
  'Popular': 'জনপ্রিয়',
  'No data found': 'কোনো তথ্য পাওয়া যায়নি',
  'Search products...': 'পণ্য খুঁজুন...',
  'Search orders...': 'অর্ডার খুঁজুন...',
  'Search customers...': 'কাস্টমার খুঁজুন...',
  'Success': 'সফল হয়েছে',
  'Error': 'ত্রুটি',
  'Warning': 'সতর্কতা',
  'Optional': 'ঐচ্ছিক',
  'Required': 'আবশ্যক',
};

const NORMALIZED_EN_TO_BN = new Map<string, string>();
for (const [en, bn] of Object.entries(EXACT_EN_TO_BN)) {
  NORMALIZED_EN_TO_BN.set(en.trim().toLowerCase(), bn);
}

const LATIN_LETTER_RE = /[A-Za-z]/;
const EMAIL_OR_URL_RE = /^(https?:\/\/|mailto:|tel:|www\.|\S+@\S+\.\S+)/i;

/**
 * Translates exact known English UI labels to Bengali while strictly preserving
 * brand names ("BAPARI SHOP"), URLs, emails, phone numbers, SKUs, and user data.
 */
export function translateEnToBn(raw: string): string {
  if (!raw || !LATIN_LETTER_RE.test(raw)) return raw;

  const leading = raw.match(/^\s*/)?.[0] ?? '';
  const trailing = raw.match(/\s*$/)?.[0] ?? '';
  const trimmed = raw.trim();
  if (!trimmed || EMAIL_OR_URL_RE.test(trimmed)) return raw;

  // Never translate brand name
  if (/^bapari(\s+shop)?$/i.test(trimmed)) return raw;

  const direct = NORMALIZED_EN_TO_BN.get(trimmed.toLowerCase());
  if (direct !== undefined) {
    return leading + direct + trailing;
  }

  // Exact match stripping trailing punctuation (":", ".", "!", "?", "...")
  const punctMatch = trimmed.match(/^(.+?)([.,:;!?]+)$/);
  if (punctMatch) {
    const [, core, punct] = punctMatch;
    const coreMatch = NORMALIZED_EN_TO_BN.get(core.trim().toLowerCase());
    if (coreMatch !== undefined) {
      return leading + coreMatch + punct + trailing;
    }
  }

  return raw;
}

