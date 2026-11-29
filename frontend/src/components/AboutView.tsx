import React from 'react';
import {
  BookOpen,
  Clock,
  MapPin,
  Armchair,
  Laptop,
  BookMarked,
  HelpCircle,
} from 'lucide-react';

interface Props {
  onBackToCheckin?: () => void;
}

export const AboutView: React.FC<Props> = () => {
  return (
    <div className="w-full max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-8 sm:py-12 space-y-8 animate-fadeIn">
      {/* Clean Library Intro Header */}
      <div className="text-center max-w-2xl mx-auto space-y-3">
        <div className="inline-flex items-center justify-center w-14 h-14 rounded-2xl bg-blue-50 text-blue-600 mb-1">
          <BookOpen className="w-7 h-7" />
        </div>
        <h2 className="text-2xl sm:text-3xl font-bold text-slate-900 tracking-tight">
          หอสมุดกลาง มหาวิทยาลัยราชภัฏศรีสะเกษ
        </h2>
        <p className="text-base sm:text-lg text-slate-500 font-medium leading-relaxed">
          สำนักวิทยบริการและเทคโนโลยีสารสนเทศ แหล่งเรียนรู้และพื้นที่อ่านหนังสือสำหรับนักศึกษา บุคลากร และบุคคลทั่วไป
        </p>
      </div>

      {/* Essential Info: Hours & Location */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
        <div className="rounded-3xl border border-slate-200/90 bg-white p-6 sm:p-7 shadow-xs space-y-3">
          <div className="flex items-center gap-3">
            <div className="p-2.5 rounded-2xl bg-blue-50 text-blue-600">
              <Clock className="w-5 h-5" />
            </div>
            <h3 className="text-lg font-bold text-slate-900">เวลาเปิดให้บริการ</h3>
          </div>
          <div className="space-y-1.5 text-slate-600 text-base leading-relaxed">
            <p>
              <strong className="text-slate-900">วันจันทร์ – วันศุกร์:</strong> 08:00 – 16:00 น.
            </p>
            <p className="text-sm text-slate-500">
              ปิดให้บริการวันเสาร์ – อาทิตย์ และวันหยุดนักขัตฤกษ์
            </p>
          </div>
        </div>

        <div className="rounded-3xl border border-slate-200/90 bg-white p-6 sm:p-7 shadow-xs space-y-3">
          <div className="flex items-center gap-3">
            <div className="p-2.5 rounded-2xl bg-emerald-50 text-emerald-600">
              <MapPin className="w-5 h-5" />
            </div>
            <h3 className="text-lg font-bold text-slate-900">สถานที่ตั้ง</h3>
          </div>
          <div className="space-y-1.5 text-slate-600 text-base leading-relaxed">
            <p className="font-semibold text-slate-800">
              อาคารสำนักวิทยบริการและเทคโนโลยีสารสนเทศ
            </p>
            <p className="text-sm text-slate-500">
              319 ถนนไทยพันทา ตำบลโพธิ์ อำเภอเมืองศรีสะเกษ จังหวัดศรีสะเกษ 33000
            </p>
          </div>
        </div>
      </div>

      {/* Library Services & Zones */}
      <div className="rounded-3xl border border-slate-200/90 bg-white p-6 sm:p-8 shadow-xs space-y-5">
        <h3 className="text-lg sm:text-xl font-bold text-slate-900">
          บริการและพื้นที่ภายในหอสมุด
        </h3>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div className="p-5 rounded-2xl bg-slate-50/80 border border-slate-100 space-y-2">
            <div className="w-10 h-10 rounded-xl bg-white border border-slate-200/80 text-blue-600 flex items-center justify-center">
              <BookMarked className="w-5 h-5" />
            </div>
            <h4 className="font-bold text-slate-900 text-base">บริการยืม-คืนหนังสือ</h4>
            <p className="text-sm text-slate-500 leading-relaxed">
              หนังสือวิชาการ ตำราเรียน วารสาร และสื่อสิ่งพิมพ์หลากหลายสาขาวิชา
            </p>
          </div>

          <div className="p-5 rounded-2xl bg-slate-50/80 border border-slate-100 space-y-2">
            <div className="w-10 h-10 rounded-xl bg-white border border-slate-200/80 text-emerald-600 flex items-center justify-center">
              <Armchair className="w-5 h-5" />
            </div>
            <h4 className="font-bold text-slate-900 text-base">พื้นที่อ่านหนังสือ</h4>
            <p className="text-sm text-slate-500 leading-relaxed">
              โซนอ่านหนังสือเงียบสงบ และพื้นที่นั่งทำงานกลุ่มสำหรับนักศึกษา
            </p>
          </div>

          <div className="p-5 rounded-2xl bg-slate-50/80 border border-slate-100 space-y-2">
            <div className="w-10 h-10 rounded-xl bg-white border border-slate-200/80 text-indigo-600 flex items-center justify-center">
              <Laptop className="w-5 h-5" />
            </div>
            <h4 className="font-bold text-slate-900 text-base">สืบค้นและอินเทอร์เน็ต</h4>
            <p className="text-sm text-slate-500 leading-relaxed">
              เครื่องคอมพิวเตอร์สืบค้นฐานข้อมูลออนไลน์ และบริการ Wi-Fi ครอบคลุมทั่วอาคาร
            </p>
          </div>
        </div>
      </div>

      {/* Simple Visitor Guidelines */}
      <div className="rounded-3xl border border-slate-200/90 bg-white p-6 sm:p-8 shadow-xs space-y-3">
        <h3 className="text-lg font-bold text-slate-900">คำแนะนำสำหรับผู้เข้าใช้บริการ</h3>
        <ul className="space-y-2.5 text-sm sm:text-base text-slate-600">
          <li className="flex items-start gap-2.5">
            <span className="w-1.5 h-1.5 rounded-full bg-blue-600 mt-2.5 shrink-0" />
            <span>สแกนบัตรนักศึกษาหรือแจ้งรหัสนักศึกษาที่จุดบริการด้านหน้าก่อนเข้าใช้งานทุกครั้ง</span>
          </li>
          <li className="flex items-start gap-2.5">
            <span className="w-1.5 h-1.5 rounded-full bg-blue-600 mt-2.5 shrink-0" />
            <span>โปรดช่วยกันรักษาความสงบ งดใช้เสียงดัง และงดนำอาหารหรือเครื่องดื่มเข้าพื้นที่อ่านหนังสือ</span>
          </li>
          <li className="flex items-start gap-2.5">
            <span className="w-1.5 h-1.5 rounded-full bg-blue-600 mt-2.5 shrink-0" />
            <span>หากต้องการความช่วยเหลือในการสืบค้นหนังสือ สามารถติดต่อเจ้าหน้าที่บรรณารักษ์ประจำเคาน์เตอร์ได้ทันที</span>
          </li>
        </ul>
      </div>

      {/* Help Note */}
      <div className="rounded-2xl border border-blue-100 bg-blue-50/70 px-5 py-4 flex items-center justify-center gap-2.5 text-sm text-blue-900 text-center">
        <HelpCircle className="w-4 h-4 text-blue-600 shrink-0" />
        <span className="font-medium">
          สอบถามเพิ่มเติมได้ที่เคาน์เตอร์บริการชั้น 1 อาคารสำนักวิทยบริการและเทคโนโลยีสารสนเทศ
        </span>
      </div>
    </div>
  );
};
