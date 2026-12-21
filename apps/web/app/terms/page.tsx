import { PolicyPage } from '../components/policy-page';

export const metadata = { title: 'Terms of service' };

export default function Terms() {
  return <PolicyPage title="Terms of service" effectiveDate="2026-12-21">
    <p id="english"><a href="#arabic" lang="ar" dir="rtl">اقرأ شروط الخدمة بالعربية</a></p>
    <p>Rwaq Falak operates the KDeck mobile app, desktop agent and website from Egypt.
      These terms cover your use of all three. Use KDeck only if you agree to these terms and
      can legally do so. If you use KDeck for an organization, you need its authorization.</p>

    <h2>Free controls and desktop licenses</h2>
    <p>The practice deck simulates actions. To control a computer, you need the mobile app and a
      compatible KDeck Agent. Pair them on a trusted private network. Free local controls include
      selected app launches, media controls and a trackpad. They require no account or payment.</p>
    <p>You may use KDeck on devices you own or have permission to control. An existing desktop
      license unlocks features such as custom decks and workflows on one active computer at a time.
      Contact support for help moving your license. Keep your sign-in codes, license key and pairing
      codes private. Do not resell access, share a key to bypass device limits or disable security checks.</p>

    <h2>Pairing, Live and remote access</h2>
    <p>Pair only phones you trust. A phone paired for licensed controls can start Live and view
      your screen without a new prompt on the computer each time. It can see notifications and
      documents. Get permission before sharing anyone else’s information. Review commands and
      workflows before running them. They can immediately send keystrokes, change files or act
      through a connected account.</p>
    <p>Turning on remote access lets previously paired phones on the same account control your
      computer over the internet. Signing out on the phone may leave a connection open.
      In the desktop tray, choose <strong>Stop sharing screen</strong> to end Live or turn off
      remote access to disconnect remote phones. If a phone is lost or no longer trusted,
      choose <strong>Forget all phones</strong> to revoke all pairings.</p>

    <h2>Acceptable use and access restrictions</h2>
    <p>Do not use KDeck to monitor people without permission, compromise devices, bypass access
      controls, send spam, harass others or infringe their rights. We may restrict access to
      address misuse or a security risk. You can ask support to review a restriction.</p>

    <h2>App stores and connected services</h2>
    <p>The terms and licenses of the store you use also apply to downloads and updates.
      Optional services such as Spotify have their own terms and permissions. Check the account
      and action before you proceed. You can disconnect a service in your dashboard. You may
      also need to revoke access or undo previous actions with the provider. Network outages,
      device settings and provider changes can interrupt these features.</p>

    <h2>Billing, cancellation and refunds</h2>
    <p>New sales are paused. Existing desktop licenses are one-time purchases. If you separately
      subscribed to AI Pro, it may renew at the price and interval in your purchase confirmation
      until cancelled. Generative tools are unavailable in this release.</p>
    <p>Check your subscription status in <a href="/dashboard/billing">Billing</a>.
      To cancel, contact support at the address below. Self-service cancellation is currently
      unavailable. <strong>Charges may continue until cancellation is confirmed.</strong>{' '}
      Keep your confirmation. If you cannot sign in, see an unexpected charge or want a refund,
      contact support with the order reference if available. These terms preserve all consumer
      rights and remedies that apply by law.</p>

    <h2>Ending use and deleting your account</h2>
    <p>You can unpair devices and uninstall KDeck at any time. Signing out or uninstalling leaves
      your account and any subscription in place. Confirming <a href="/delete-account">account deletion</a>{' '}
      permanently ends access to your license and starts data removal and subscription cancellation.
      Check your private deletion receipt for pending steps. Contact support if cancellation is
      unconfirmed. The <a href="/privacy">privacy policy</a> explains what we retain and how to
      remove data left on your devices.</p>

    <h2>Updates to these terms</h2>
    <p>We publish changes here with the date they take effect. Contact us below if you have a
      question or complaint about these terms or the service.</p>
    <ArabicTerms />
  </PolicyPage>;
}

function ArabicTerms() {
  return <section lang="ar" dir="rtl" aria-labelledby="arabic">
    <h2 id="arabic">شروط الخدمة</h2>
    <p>تسري هذه الشروط اعتبارًا من ٢١ ديسمبر ٢٠٢٦. <a href="#english" lang="en" dir="ltr">Read in English</a></p>
    <p>تدير <bdi>Rwaq Falak</bdi> من مصر تطبيق <bdi>KDeck</bdi> للهاتف وبرنامج الكمبيوتر والموقع الإلكتروني.
      تسري هذه الشروط على استخدامك للخدمات الثلاث. لا تستخدمها إلا إذا وافقت على الشروط وكانت لديك
      الأهلية القانونية لذلك. إذا كنت تستخدمها نيابة عن جهة، فيجب أن تكون مفوضًا منها.</p>

    <h2>التحكم المجاني وتراخيص الكمبيوتر</h2>
    <p>تحاكي لوحة التدريب الأوامر دون تنفيذها. للتحكم في الكمبيوتر، تحتاج إلى تطبيق الهاتف وإصدار متوافق
      من <bdi>KDeck Agent</bdi>. أقرن الجهازين على شبكة خاصة موثوقة. يتيح لك التحكم المحلي المجاني فتح
      تطبيقات محددة والتحكم في الوسائط واستخدام لوحة اللمس دون حساب أو دفع.</p>
    <p>يجوز لك استخدام الخدمة على الأجهزة التي تملكها أو لديك إذن بالتحكم فيها. يتيح ترخيص الكمبيوتر
      الحالي ميزات مثل اللوحات المخصصة وسير العمل على كمبيوتر واحد نشط في كل مرة. تواصل مع الدعم
      للمساعدة في نقل الترخيص. حافظ على سرية رموز الدخول والاقتران ومفتاح الترخيص. يُحظر إعادة بيع
      حق الوصول أو مشاركة المفتاح لتجاوز عدد الأجهزة المسموح به أو تعطيل فحوص الأمان.</p>

    <h2>الاقتران والعرض المباشر والوصول عن بُعد</h2>
    <p>لا تقرن إلا هاتفًا تثق به. يمكن للهاتف المقترن لاستخدام الميزات المرخصة بدء العرض المباشر
      ورؤية الشاشة، بما فيها الإشعارات والمستندات، دون طلب موافقة جديدة على الكمبيوتر في كل مرة.
      احصل على الإذن قبل مشاركة معلومات الآخرين. راجع الأوامر وخطوات سير العمل قبل تشغيلها، فقد
      تُرسل ضغطات مفاتيح أو تُغيّر ملفات أو تنفذ إجراءات عبر حساب متصل فورًا.</p>
    <p>عند تفعيل الوصول عن بُعد، تستطيع الهواتف المقترنة مسبقًا بالحساب نفسه التحكم في الكمبيوتر عبر
      الإنترنت. قد يظل الاتصال قائمًا بعد تسجيل الخروج من الهاتف. من قائمة البرنامج بجوار ساعة الكمبيوتر،
      اختر <bdi>Stop sharing screen</bdi> لإنهاء العرض المباشر أو عطّل الوصول عن بُعد لإنهاء الاتصال عبر
      الإنترنت. إذا فُقد هاتف أو لم تعد تثق به، اختر <bdi>Forget all phones</bdi> لإلغاء جميع عمليات الاقتران.</p>

    <h2>الاستخدام المقبول وقيود الوصول</h2>
    <p>يُحظر استخدام الخدمة لمراقبة الأشخاص دون إذن أو اختراق الأجهزة أو تجاوز ضوابط الوصول أو إرسال
      رسائل مزعجة أو مضايقة الآخرين أو انتهاك حقوقهم. قد نقيّد الوصول لمعالجة إساءة الاستخدام أو خطر
      أمني. يمكنك طلب مراجعة القرار من فريق الدعم.</p>

    <h2>متاجر التطبيقات والخدمات المتصلة</h2>
    <p>تسري أيضًا شروط المتجر الذي تستخدمه وتراخيصه على التنزيلات والتحديثات. للخدمات الاختيارية
      مثل <bdi>Spotify</bdi> شروطها وأذوناتها الخاصة. تحقّق من الحساب والإجراء قبل المتابعة. يمكنك فصل الخدمة
      من لوحة التحكم، وقد تحتاج إلى إلغاء الإذن أو التراجع عن إجراءات سابقة لدى مقدم الخدمة نفسه.
      قد تتعطل هذه الميزات بسبب انقطاع الشبكة أو إعدادات الجهاز أو تغييرات لدى مقدم الخدمة.</p>

    <h2>الفوترة والإلغاء واسترداد المبالغ</h2>
    <p>المبيعات الجديدة متوقفة مؤقتًا. تراخيص الكمبيوتر الحالية مدفوعة مرة واحدة. إذا اشتركت بشكل منفصل
      في <bdi>AI Pro</bdi> فقد يتجدد الاشتراك بالسعر والدورية المذكورين في تأكيد الشراء حتى إلغائه.
      أدوات الذكاء الاصطناعي التوليدي غير متاحة في هذا الإصدار.</p>
    <p>راجع حالة اشتراكك في <a href="/dashboard/billing">قسم الفوترة</a>. للإلغاء، راسل الدعم على العنوان
      أدناه. لا يتوفر حاليًا إلغاء الاشتراك ذاتيًا. <strong>قد يستمر تحصيل الرسوم حتى تأكيد الإلغاء.</strong>{' '}
      احتفظ بالتأكيد. إذا تعذّر تسجيل الدخول أو ظهرت رسوم غير متوقعة أو أردت استرداد مبلغ، فراسل الدعم
      مع ذكر رقم الطلب إن توفر. تظل جميع حقوق المستهلك ووسائل الإنصاف المقررة قانونًا محفوظة.</p>

    <h2>إنهاء الاستخدام وحذف الحساب</h2>
    <p>يمكنك إلغاء الاقتران وإزالة التطبيق في أي وقت. لا يؤدي تسجيل الخروج أو إزالة التطبيق إلى حذف الحساب
      أو إلغاء الاشتراك. يؤدي تأكيد <a href="/delete-account">حذف الحساب</a> إلى إنهاء حق الوصول إلى الترخيص
      نهائيًا وبدء إجراءات حذف البيانات وإلغاء الاشتراك. تابع الخطوات المعلقة عبر إيصال الحذف الخاص بك.
      تواصل مع الدعم إذا لم يتأكد الإلغاء. توضّح <a href="/privacy">سياسة الخصوصية</a> ما نحتفظ به وكيفية
      إزالة البيانات المتبقية على أجهزتك.</p>

    <h2>تحديث الشروط والتواصل معنا</h2>
    <p>ننشر التغييرات هنا مع تاريخ سريانها. للأسئلة والشكاوى، راسلنا على عنوان البريد الإلكتروني أدناه.
      لا ترسل كلمات المرور أو رموز التحقق أو بيانات الدفع أو مفاتيح الترخيص أو روابط الإيصالات الخاصة.</p>
  </section>;
}
