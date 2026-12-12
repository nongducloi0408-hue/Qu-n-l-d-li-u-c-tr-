import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AlertTriangle, Camera, Loader2, Plus, ScanText, Sparkles, Trash2, Upload, X, ZoomIn } from 'lucide-react';
import Modal from './Modal.jsx';
import DateInput from './DateInput.jsx';
import VisaSymbolSelect from './VisaSymbolSelect.jsx';
import { apiRequest, apiUpload } from '../api/client.js';
import { captureVideoFrameAsFile, compressImageFile, isSupportedImageFile } from '../utils/image.js';
import { parseTd3MrzClient } from '../utils/mrz.js';
import {
  makePersonCompositeKey,
  normalizeDocNumberKey,
  normalizeGenderDisplay,
  normalizeNationalityDisplay,
} from '../utils/normalization.js';
import { validateResidentRecord } from '../utils/validation.js';
import {
  DECLARATION_STATUSES,
  ENTRY_DOC_TYPES,
  FOREIGNER_CATEGORIES,
  FOREIGNER_RESIDENCE_TYPES,
  inferForeignerCategory,
  RELATIONSHIPS,
  RESIDENCE_STATUSES,
  RESIDENCE_TYPES,
  WORK_PERMIT_STATUSES,
} from '../utils/constants.js';
import {
  addDaysToIso,
  calcAgeFromIso,
  computeForeignerStayDurationClient,
  formatDate,
  getEditableAreas,
  getTodayIso,
  resolveSystemEntryDateClient,
} from '../utils/format.js';

export default function ResidentFormModal({
  user,
  areas = [],
  resident = null,
  defaultHousehold = null,
  defaultSubjectType = 'vietnamese',
  defaultForeignerCategory = '',
  households = [],
  onClose,
  onSaved,
}) {
  const isEdit = Boolean(resident?.id);
  const editableAreas = getEditableAreas(user, areas);

  const initialSubject = resident?.subject_type ?? defaultSubjectType ?? 'vietnamese';

  const [form, setForm] = useState({
    subject_type: initialSubject,
    household_id: resident?.household_id ? String(resident.household_id) : defaultHousehold?.id ? String(defaultHousehold.id) : '',
    full_name: resident?.full_name ?? '',
    dob: resident?.dob ?? '1995-01-01',
    gender: resident?.gender ?? 'Nam',
    id_type: resident?.id_type ?? (initialSubject === 'foreigner' ? 'Hộ chiếu' : 'CCCD'),
    id_number: resident?.id_number ?? '',
    phone: resident?.phone ?? '',
    area_id: resident?.area_id
      ? String(resident.area_id)
      : defaultHousehold?.area_id
      ? String(defaultHousehold.area_id)
      : editableAreas[0]?.id
      ? String(editableAreas[0].id)
      : '',
    address: resident?.address ?? defaultHousehold?.address ?? '',
    residence_type: resident?.residence_type ?? (initialSubject === 'foreigner' ? 'Tạm trú' : 'Tạm trú'),
    residence_status: resident?.residence_status ?? 'Đang cư trú',
    system_entry_date: resident ? resolveSystemEntryDateClient(resident) || getTodayIso() : getTodayIso(),
    registration_date: resident?.registration_date ?? getTodayIso(),
    expiry_date:
      resident?.expiry_date ?? (isEdit ? '' : addDaysToIso(getTodayIso(), 180)),
    notes: resident?.notes ?? '',

    // Trường Công dân Việt Nam
    hometown: resident?.hometown ?? '',
    permanent_address: resident?.permanent_address ?? '',
    occupation: resident?.occupation ?? '',
    relationship: resident?.relationship ?? 'Thành viên',
    stay_reason: resident?.stay_reason ?? '',

    // Trường Người nước ngoài
    nationality: resident?.nationality && resident.nationality !== 'Việt Nam' ? resident.nationality : '',
    passport_expiry_date: resident?.passport_expiry_date ?? '',
    entry_doc_type: resident?.entry_doc_type || 'Thị thực',
    visa_type: resident?.visa_type ?? '',
    visa_symbol: resident?.visa_symbol ?? '',
    visa_number: resident?.visa_number ?? '',
    visa_issue_date: resident?.visa_issue_date ?? '',
    visa_expiry_date: resident?.visa_expiry_date ?? '',
    entry_date: resident?.entry_date ?? getTodayIso(),
    entry_port: resident?.entry_port ?? 'Sân bay Nội Bài',
    sponsor_name: resident?.sponsor_name ?? defaultHousehold?.name ?? '',
    sponsor_phone: resident?.sponsor_phone ?? defaultHousehold?.head_phone ?? '',
    declaration_status: resident?.declaration_status ?? 'Đã khai báo',
    job_position: resident?.job_position ?? '',
    workplace: resident?.workplace ?? '',
    workplace_address: resident?.workplace_address ?? '',
    work_permit_status: resident?.work_permit_status ?? '',
    foreigner_category: resident?.foreigner_category || defaultForeignerCategory || 'Diện 4',

    // Trường mở rộng theo biểu mẫu 15 cột
    room_number: resident?.room_number ?? '',
    expected_stay_duration: resident?.expected_stay_duration ?? '',
    accommodation_name: resident?.accommodation_name ?? '',
    ward: resident?.ward ?? '',
    province: resident?.province ?? '',
    entry_purpose: resident?.entry_purpose ?? '',
    actual_departure_date: resident?.actual_departure_date ?? '',
    checkout_by: resident?.checkout_by ?? '',

    // Trẻ em ở cùng (áp dụng cho cả VN và Người nước ngoài)
    has_children: Boolean(resident?.has_children),
    children_count:
      resident?.children_count ?? (Array.isArray(resident?.children) ? resident.children.length : 0),
    children: (Array.isArray(resident?.children) ? resident.children : []).map((c) => ({
      full_name: c.full_name || '',
      dob: c.dob || '',
      age: c.age ?? '',
      gender: c.gender || 'Nam',
      nationality: c.nationality || '',
      relationship_note: c.relationship_note || '',
    })),
  });
  const [categoryTouched, setCategoryTouched] = useState(Boolean(resident?.foreigner_category || defaultForeignerCategory));

  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [submitAttempted, setSubmitAttempted] = useState(false);
  const [dupCheckState, setDupCheckState] = useState({ exactMatch: null, suspectedMatches: [] });
  const initialSnapshotRef = useRef(JSON.stringify(form));

  const validation = useMemo(() => validateResidentRecord(form), [form]);
  const visibleIssues = useMemo(() => {
    if (isEdit || submitAttempted) return validation.issues;
    // Khi đang nhập mới lần đầu, chỉ hiện lỗi định dạng/logic khi người dùng đã nhập giá trị vào trường đó
    return validation.issues.filter((iss) => !iss.code.startsWith('MISSING_'));
  }, [validation.issues, isEdit, submitAttempted]);

  useEffect(() => {
    const docKey = normalizeDocNumberKey(form.id_number);
    const natForKey = form.subject_type === 'foreigner' ? form.nationality : 'Việt Nam';
    const personKey = makePersonCompositeKey(form.full_name, form.dob, natForKey);
    if (!docKey && !personKey) {
      setDupCheckState({ exactMatch: null, suspectedMatches: [] });
      return undefined;
    }

    let cancelled = false;
    const timer = setTimeout(() => {
      apiRequest('/residents/check-duplicates', {
        method: 'POST',
        body: {
          excludeId: resident?.id || null,
          idNumbers: docKey ? [docKey] : [],
          items: personKey
            ? [
                {
                  id_number: docKey,
                  full_name: form.full_name,
                  dob: form.dob,
                  nationality: natForKey,
                },
              ]
            : [],
        },
      })
        .then((res) => {
          if (cancelled) return;
          const exact = docKey ? res?.exactByDocKey?.[docKey] || res?.duplicates?.[docKey] || null : null;
          const suspectedRaw = personKey ? res?.suspectedByPersonKey?.[personKey] || [] : [];
          const suspected = suspectedRaw.filter(
            (m) => (!exact || m.id !== exact.id) && (m.id_number_norm || normalizeDocNumberKey(m.id_number)) !== docKey
          );
          setDupCheckState({ exactMatch: exact, suspectedMatches: suspected });
        })
        .catch(() => {
          if (!cancelled) setDupCheckState({ exactMatch: null, suspectedMatches: [] });
        });
    }, 380);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [form.id_number, form.full_name, form.dob, form.nationality, form.subject_type, resident?.id]);

  // State cho Quét tự động từ ảnh giấy tờ (NNN)
  const [scanImages, setScanImages] = useState([]); // { id, file, previewUrl, name }
  const [scanning, setScanning] = useState(false);
  const [scanError, setScanError] = useState('');
  const [scanNotice, setScanNotice] = useState('');
  const [scanSuccess, setScanSuccess] = useState('');
  const [mrzOpen, setMrzOpen] = useState(false);
  const [mrzText, setMrzText] = useState('');
  const [isOnline, setIsOnline] = useState(() =>
    typeof navigator !== 'undefined' ? navigator.onLine !== false : true
  );
  const [autoFilledFields, setAutoFilledFields] = useState(() => new Set());
  const [uncertainFields, setUncertainFields] = useState(() => new Set());
  const [zoomedUrl, setZoomedUrl] = useState('');
  const [webcamOpen, setWebcamOpen] = useState(false);
  const [webcamError, setWebcamError] = useState('');

  const uploadInputRef = useRef(null);
  const cameraInputRef = useRef(null);
  const videoRef = useRef(null);
  const streamRef = useRef(null);
  const scanImagesRef = useRef([]);
  scanImagesRef.current = scanImages;

  const stopWebcam = () => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    setWebcamOpen(false);
  };

  useEffect(() => {
    const onOnline = () => setIsOnline(true);
    const onOffline = () => setIsOnline(false);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((t) => t.stop());
      }
      scanImagesRef.current.forEach((img) => {
        if (img.previewUrl) URL.revokeObjectURL(img.previewUrl);
      });
    };
  }, []);

  const addSelectedImageFiles = async (fileList) => {
    const incoming = Array.from(fileList || []);
    if (incoming.length === 0) return;

    setScanError('');
    setScanNotice('');
    setScanSuccess('');

    const valid = incoming.filter(isSupportedImageFile);
    if (valid.length === 0) {
      setScanError('Chỉ hỗ trợ ảnh định dạng JPG, PNG hoặc WEBP.');
      return;
    }

    const availableSlots = Math.max(0, 5 - scanImagesRef.current.length);
    if (availableSlots === 0) {
      setScanError('Tối đa 5 ảnh mỗi lần quét. Vui lòng xóa bớt ảnh cũ nếu cần thêm ảnh mới.');
      return;
    }

    const chosen = valid.slice(0, availableSlots);
    const compressedItems = await Promise.all(
      chosen.map(async (rawFile, idx) => {
        const file = await compressImageFile(rawFile);
        return {
          id: `${Date.now()}-${idx}-${Math.random().toString(36).slice(2, 7)}`,
          file,
          previewUrl: URL.createObjectURL(file),
          name: rawFile.name || `anh-giay-to-${idx + 1}.jpg`,
        };
      })
    );

    setScanImages((prev) => [...prev, ...compressedItems]);
  };

  const removeScanImage = (id) => {
    setScanImages((prev) => {
      const target = prev.find((item) => item.id === id);
      if (target?.previewUrl) URL.revokeObjectURL(target.previewUrl);
      return prev.filter((item) => item.id !== id);
    });
  };

  const handleOpenCamera = async () => {
    setScanError('');
    setWebcamError('');
    const isMobile = /Android|iPhone|iPad|iPod/i.test(navigator.userAgent || '');
    if (isMobile || !navigator.mediaDevices?.getUserMedia) {
      cameraInputRef.current?.click();
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: 'environment' }, width: { ideal: 1920 }, height: { ideal: 1080 } },
        audio: false,
      });
      streamRef.current = stream;
      setWebcamOpen(true);
      setTimeout(() => {
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          videoRef.current.play().catch(() => {});
        }
      }, 40);
    } catch {
      // Nếu thiết bị không có webcam hoặc từ chối quyền, fallback sang input chụp/chọn ảnh
      cameraInputRef.current?.click();
    }
  };

  const handleCaptureFromWebcam = async () => {
    if (!videoRef.current) return;
    const file = await captureVideoFrameAsFile(videoRef.current);
    stopWebcam();
    if (file) {
      await addSelectedImageFiles([file]);
    }
  };

  const handleParseLocalMrz = () => {
    setScanError('');
    setScanNotice('');
    setScanSuccess('');

    const parsed = parseTd3MrzClient(mrzText);
    if (!parsed) {
      setScanError(
        'Chưa nhận diện được mã MRZ hộ chiếu hợp lệ. Vui lòng nhập đủ 2 dòng ở đáy trang hộ chiếu (dòng 1 bắt đầu bằng P<...).'
      );
      return;
    }

    const filled = new Set();
    setForm((prev) => {
      const next = { ...prev };
      if (parsed.full_name) {
        next.full_name = parsed.full_name;
        filled.add('full_name');
      }
      if (parsed.date_of_birth) {
        next.dob = parsed.date_of_birth;
        filled.add('dob');
      }
      if (parsed.gender) {
        next.gender = parsed.gender;
        filled.add('gender');
      }
      if (parsed.nationality) {
        next.nationality = parsed.nationality;
        filled.add('nationality');
      }
      if (parsed.passport_number) {
        next.id_number = parsed.passport_number;
        filled.add('id_number');
      }
      if (parsed.passport_expiry_date) {
        next.passport_expiry_date = parsed.passport_expiry_date;
        filled.add('passport_expiry_date');
      }
      return next;
    });

    setAutoFilledFields(filled);
    setUncertainFields(new Set());
    setScanSuccess(
      `Đã giải mã MRZ cục bộ (không cần Internet) và điền ${filled.size} trường thông tin hộ chiếu. Vui lòng kiểm tra lại trước khi Lưu.`
    );
  };

  const handleScanDocuments = async () => {
    if (scanImages.length === 0) {
      setScanError('Vui lòng chụp hoặc tải lên ít nhất 1 ảnh giấy tờ trước khi đọc tự động.');
      return;
    }

    setScanError('');
    setScanNotice('');
    setScanSuccess('');

    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      setScanNotice('Đang ở chế độ ngoại tuyến, vui lòng nhập thông tin thủ công.');
      return;
    }

    setScanning(true);

    try {
      const fd = new FormData();
      scanImages.forEach((img) => {
        fd.append('images', img.file, img.name);
      });

      const res = await apiUpload('/residents/ocr-documents', fd);
      if (res?.offline || !res?.data) {
        setScanNotice(
          res?.message || 'Đang ở chế độ ngoại tuyến, vui lòng nhập thông tin thủ công.'
        );
        return;
      }
      const d = res.data;

      const filled = new Set();
      const uncertain = new Set();

      const mapUncertainKey = {
        full_name: 'full_name',
        date_of_birth: 'dob',
        gender: 'gender',
        nationality: 'nationality',
        passport_number: 'id_number',
        passport_expiry_date: 'passport_expiry_date',
        document_type: 'entry_doc_type',
        visa_symbol: 'visa_symbol',
        visa_number: 'visa_number',
        document_issue_date: 'visa_issue_date',
        document_expiry_date: 'visa_expiry_date',
        entry_date: 'entry_date',
        entry_port: 'entry_port',
      };

      (d.uncertain_fields || []).forEach((k) => {
        const mapped = mapUncertainKey[k] || k;
        uncertain.add(mapped);
      });

      setForm((prev) => {
        const next = { ...prev };
        if (d.full_name) {
          next.full_name = d.full_name;
          filled.add('full_name');
        }
        if (d.date_of_birth) {
          next.dob = d.date_of_birth;
          filled.add('dob');
        }
        if (d.gender) {
          next.gender = d.gender;
          filled.add('gender');
        }
        if (d.nationality) {
          next.nationality = d.nationality;
          filled.add('nationality');
        }
        if (d.passport_number) {
          next.id_number = d.passport_number;
          filled.add('id_number');
        }
        if (d.passport_expiry_date) {
          next.passport_expiry_date = d.passport_expiry_date;
          filled.add('passport_expiry_date');
        }
        if (d.document_type) {
          next.entry_doc_type = d.document_type;
          filled.add('entry_doc_type');
        }
        if (d.visa_symbol) {
          next.visa_symbol = d.visa_symbol;
          filled.add('visa_symbol');
        }
        if (d.visa_number) {
          next.visa_number = d.visa_number;
          filled.add('visa_number');
        }
        if (d.document_issue_date) {
          next.visa_issue_date = d.document_issue_date;
          filled.add('visa_issue_date');
        }
        if (d.document_expiry_date) {
          next.visa_expiry_date = d.document_expiry_date;
          filled.add('visa_expiry_date');
        }
        if (d.entry_date) {
          next.entry_date = d.entry_date;
          filled.add('entry_date');
        }
        if (d.entry_port) {
          next.entry_port = d.entry_port;
          filled.add('entry_port');
        }

        if (!categoryTouched) {
          next.foreigner_category = inferForeignerCategory({
            entry_doc_type: next.entry_doc_type,
            visa_symbol: next.visa_symbol,
            visa_type: next.visa_type,
            residence_type: next.residence_type,
            sponsor_name: next.sponsor_name,
            stay_reason: next.stay_reason,
          });
          filled.add('foreigner_category');
        }

        return next;
      });

      setAutoFilledFields(filled);
      setUncertainFields(uncertain);
      setScanSuccess(
        `Đã tự động điền ${filled.size} trường thông tin từ ${scanImages.length} ảnh (ô màu vàng nhạt). Vui lòng đối chiếu lại với ảnh giấy tờ bên cạnh trước khi bấm Lưu.`
      );
    } catch (err) {
      const msg = String(err?.message || '');
      const isOfflineOrNetwork =
        (typeof navigator !== 'undefined' && navigator.onLine === false) ||
        err instanceof TypeError ||
        err?.status === 502 ||
        err?.status === 503 ||
        /failed to fetch|networkerror|load failed|ngoại tuyến|không thể kết nối/i.test(msg);

      if (isOfflineOrNetwork) {
        setScanNotice('Đang ở chế độ ngoại tuyến, vui lòng nhập thông tin thủ công.');
      } else {
        setScanError(
          msg ||
            'Không thể đọc thông tin từ ảnh. Bạn vẫn có thể tiếp tục nhập hoặc chỉnh sửa thủ công bên dưới.'
        );
      }
    } finally {
      setScanning(false);
    }
  };

  const getOcrInputClass = (fieldKey) => {
    if (uncertainFields.has(fieldKey)) return 'ocr-uncertain';
    if (autoFilledFields.has(fieldKey)) return 'ocr-autofilled';
    return '';
  };

  const renderOcrTag = (fieldKey) => {
    if (uncertainFields.has(fieldKey)) {
      return <span className="ocr-field-tag uncertain">Cần đối chiếu kỹ</span>;
    }
    if (autoFilledFields.has(fieldKey)) {
      return <span className="ocr-field-tag">Tự động điền</span>;
    }
    return null;
  };

  const handleRequestClose = () => {
    if (saving) return;
    if (JSON.stringify(form) !== initialSnapshotRef.current) {
      if (!window.confirm('Bạn đã nhập dữ liệu nhưng chưa lưu. Bạn có chắc chắn muốn đóng form này?')) {
        return;
      }
    }
    stopWebcam();
    onClose();
  };

  const isForeigner = form.subject_type === 'foreigner';
  const stayDuration = isForeigner ? computeForeignerStayDurationClient(form) : null;

  const makeBlankChild = (subjectType, parentNationality) => ({
    full_name: '',
    dob: '',
    age: '',
    gender: 'Nam',
    nationality: subjectType === 'foreigner' ? parentNationality || '' : 'Việt Nam',
    relationship_note: 'Con',
  });

  const handleToggleChildren = (hasKids) => {
    setForm((prev) => {
      if (!hasKids) {
        return { ...prev, has_children: false, children_count: 0, children: [] };
      }
      const nextList =
        prev.children.length > 0
          ? prev.children
          : [makeBlankChild(prev.subject_type, prev.nationality)];
      return {
        ...prev,
        has_children: true,
        children_count: Math.max(1, Number(prev.children_count || 0), nextList.length),
        children: nextList,
      };
    });
  };

  const handleChildrenCountChange = (val) => {
    const num = Math.max(0, Math.min(30, Number(val || 0)));
    setForm((prev) => {
      const nextList = [...prev.children];
      while (nextList.length < num) {
        nextList.push(makeBlankChild(prev.subject_type, prev.nationality));
      }
      if (nextList.length > num && num > 0) {
        nextList.length = num;
      }
      return {
        ...prev,
        children_count: num,
        children: nextList,
      };
    });
  };

  const updateChildRow = (idx, patch) => {
    setForm((prev) => ({
      ...prev,
      children: prev.children.map((c, i) => (i === idx ? { ...c, ...patch } : c)),
    }));
  };

  const addChildRow = () => {
    setForm((prev) => {
      const next = [...prev.children, makeBlankChild(prev.subject_type, prev.nationality)];
      return {
        ...prev,
        has_children: true,
        children_count: Math.max(next.length, Number(prev.children_count || 0)),
        children: next,
      };
    });
  };

  const removeChildRow = (idx) => {
    setForm((prev) => {
      const next = prev.children.filter((_, i) => i !== idx);
      return {
        ...prev,
        children: next,
        children_count: next.length,
      };
    });
  };

  useEffect(() => {
    if (!isEdit && form.residence_type === 'Thường trú' && !isForeigner) {
      setForm((prev) => ({ ...prev, expiry_date: '' }));
    } else if (!isEdit && (isForeigner || form.residence_type !== 'Thường trú') && !form.expiry_date) {
      const days = form.residence_type === 'Lưu trú' ? 30 : 180;
      setForm((prev) => ({ ...prev, expiry_date: addDaysToIso(getTodayIso(), days) }));
    }
  }, [form.residence_type, isForeigner, isEdit]);

  const handleSubjectSwitch = (nextType) => {
    setForm((prev) => ({
      ...prev,
      subject_type: nextType,
      id_type: nextType === 'foreigner' ? 'Hộ chiếu' : 'CCCD',
      residence_type:
        nextType === 'foreigner' && prev.residence_type === 'Thường trú' ? 'Tạm trú' : prev.residence_type,
      expiry_date:
        nextType === 'foreigner' && !prev.expiry_date
          ? addDaysToIso(getTodayIso(), 90)
          : prev.expiry_date,
    }));
  };

  const handleHouseholdChange = (hhId) => {
    const found = households.find((h) => String(h.id) === String(hhId));
    setForm((prev) => ({
      ...prev,
      household_id: hhId,
      area_id: found ? String(found.area_id) : prev.area_id,
      address: found ? found.address : prev.address,
      sponsor_name:
        prev.subject_type === 'foreigner' && found && !prev.sponsor_name ? found.name : prev.sponsor_name,
      sponsor_phone:
        prev.subject_type === 'foreigner' && found && !prev.sponsor_phone
          ? found.head_phone || ''
          : prev.sponsor_phone,
    }));
  };

  const handleNormalizeFields = () => {
    setForm((prev) => ({
      ...prev,
      id_number: String(prev.id_number || '').trim().replace(/\s+/g, '').toUpperCase(),
      gender: normalizeGenderDisplay(prev.gender) || prev.gender,
      nationality:
        prev.subject_type === 'foreigner'
          ? normalizeNationalityDisplay(prev.nationality) || prev.nationality
          : prev.nationality,
    }));
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setSubmitAttempted(true);
    setError('');

    const hardErrors = validation.issues.filter((i) => i.severity === 'error');
    if (hardErrors.length > 0) {
      setError(`Vui lòng sửa ${hardErrors.length} lỗi dữ liệu trước khi lưu: ${hardErrors.map((x) => x.message).join(' • ')}`);
      return;
    }

    if (dupCheckState.exactMatch) {
      setError(
        `Không thể lưu: Số CCCD/Hộ chiếu "${dupCheckState.exactMatch.id_number}" đã tồn tại trên hệ thống (${dupCheckState.exactMatch.full_name} - ${dupCheckState.exactMatch.area_name}).`
      );
      return;
    }

    if (dupCheckState.suspectedMatches.length > 0) {
      const m = dupCheckState.suspectedMatches[0];
      const ok = window.confirm(
        `Cảnh báo nghi ngờ trùng lặp!\n\nHồ sơ "${m.full_name}" (NS: ${formatDate(m.dob)}, QT: ${m.nationality}, Giấy tờ: ${m.id_number}, Địa bàn: ${m.area_name}) đã có trong hệ thống.\n\nBạn có chắc chắn muốn tiếp tục lưu (ví dụ trường hợp đổi hộ chiếu mới)?`
      );
      if (!ok) return;
    }

    setSaving(true);
    try {
      const payload = {
        ...form,
        area_id: Number(form.area_id),
        household_id: form.household_id ? Number(form.household_id) : null,
        system_entry_date: form.system_entry_date || getTodayIso(),
        expiry_date: form.expiry_date || null,
        passport_expiry_date: form.passport_expiry_date || null,
        visa_issue_date: form.visa_issue_date || null,
        visa_expiry_date: form.visa_expiry_date || null,
        entry_date: form.entry_date || null,
        actual_departure_date: form.actual_departure_date || null,
        visa_type:
          form.entry_doc_type === 'Thẻ tạm trú'
            ? 'Thẻ tạm trú (TRC)'
            : form.entry_doc_type === 'Miễn thị thực'
            ? 'Miễn thị thực'
            : form.visa_symbol
            ? `Thị thực ${form.visa_symbol}`
            : form.visa_type || 'Thị thực',
        has_children: Boolean(form.has_children),
        children_count: form.has_children
          ? Number(form.children_count || form.children.length || 0)
          : 0,
        children: form.has_children ? form.children : [],
      };
      if (isEdit) {
        await apiRequest(`/residents/${resident.id}`, { method: 'PUT', body: payload });
      } else {
        await apiRequest('/residents', { method: 'POST', body: payload });
      }
      onSaved();
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      title={isEdit ? `Chỉnh sửa hồ sơ: ${resident.full_name}` : 'Thêm mới hồ sơ cư trú'}
      onClose={handleRequestClose}
      closeOnBackdrop={false}
      closeOnEscape={false}
      maxWidth={isForeigner && (scanImages.length > 0 || webcamOpen) ? 1140 : 860}
      footer={
        <>
          <button type="button" className="btn btn-secondary" onClick={handleRequestClose}>
            Hủy bỏ
          </button>
          <button type="submit" form="resident-form" className="btn btn-primary" disabled={saving}>
            {saving ? 'Đang lưu...' : isEdit ? 'Lưu thay đổi' : 'Lưu hồ sơ cư trú'}
          </button>
        </>
      }
    >
      {error ? <div className="alert-box alert-error">{error}</div> : null}

      {dupCheckState.exactMatch ? (
        <div className="alert-box alert-error" style={{ flexDirection: 'column', gap: 4 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontWeight: 700 }}>
            <AlertTriangle size={15} /> Trùng chính xác Số CCCD / Hộ chiếu trong hệ thống!
          </div>
          <div style={{ fontSize: 12.5 }}>
            Số giấy tờ <strong>{dupCheckState.exactMatch.id_number}</strong> đã thuộc về hồ sơ{' '}
            <strong>{dupCheckState.exactMatch.full_name}</strong> ({dupCheckState.exactMatch.area_name || 'Chưa rõ địa bàn'}
            {dupCheckState.exactMatch.household_name ? ` • ${dupCheckState.exactMatch.household_name}` : ''}).
          </div>
        </div>
      ) : null}

      {dupCheckState.suspectedMatches.length > 0 ? (
        <div className="alert-box alert-warning" style={{ flexDirection: 'column', gap: 4 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontWeight: 700 }}>
            <AlertTriangle size={15} /> Nghi ngờ trùng (cùng Họ tên + Ngày sinh + Quốc tịch, khác số giấy tờ)
          </div>
          <div style={{ fontSize: 12.5 }}>
            Phát hiện {dupCheckState.suspectedMatches.length} hồ sơ giống thông tin:{' '}
            {dupCheckState.suspectedMatches
              .slice(0, 3)
              .map((m) => `${m.full_name} (${m.id_number} - ${m.area_name})`)
              .join('; ')}
            . Vui lòng kiểm tra trường hợp đổi hộ chiếu mới hoặc gõ nhầm 1 ký tự.
          </div>
        </div>
      ) : null}

      {visibleIssues.length > 0 ? (
        <div
          className={`alert-box ${visibleIssues.some((i) => i.severity === 'error') ? 'alert-error' : 'alert-warning'}`}
          style={{ flexDirection: 'column', gap: 6 }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', width: '100%', gap: 8, flexWrap: 'wrap' }}>
            <strong style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              <AlertTriangle size={15} /> Kiểm tra hợp lệ ({visibleIssues.filter((i) => i.severity === 'error').length} lỗi,{' '}
              {visibleIssues.filter((i) => i.severity === 'warning').length} cảnh báo)
            </strong>
            {visibleIssues.some((i) => i.code.startsWith('UNNORMALIZED_')) ? (
              <button type="button" className="btn btn-secondary btn-sm" onClick={handleNormalizeFields}>
                <Sparkles size={13} /> Chuẩn hóa nhanh
              </button>
            ) : null}
          </div>
          <ul style={{ margin: 0, paddingLeft: 18, fontSize: 12.5 }}>
            {visibleIssues.map((iss, idx) => (
              <li
                key={`${iss.code}-${idx}`}
                style={{ color: iss.severity === 'error' ? '#b71c1c' : '#8a4b00', fontWeight: iss.severity === 'error' ? 600 : 500 }}
              >
                {iss.message}
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      <div style={{ marginBottom: 16 }}>
        <div className="form-label" style={{ marginBottom: 6 }}>
          Phân loại đối tượng cư trú *
        </div>
        <div className="tab-pills">
          <button
            type="button"
            className={`tab-pill ${!isForeigner ? 'active' : ''}`}
            onClick={() => handleSubjectSwitch('vietnamese')}
          >
            Công dân Việt Nam
          </button>
          <button
            type="button"
            className={`tab-pill ${isForeigner ? 'active' : ''}`}
            onClick={() => handleSubjectSwitch('foreigner')}
          >
            Người nước ngoài
          </button>
        </div>
      </div>

      {isForeigner ? (
        <div className="ocr-scan-card">
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 10,
              flexWrap: 'wrap',
            }}
          >
            <div>
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 6,
                  fontWeight: 700,
                  color: '#1B5E20',
                  fontSize: 13.5,
                }}
              >
                <ScanText size={16} /> Quét tự động từ ảnh giấy tờ (Hộ chiếu / Thị thực / Thẻ tạm trú / Dấu nhập cảnh)
              </div>
              <div style={{ fontSize: 12, color: '#546858', marginTop: 2 }}>
                Hỗ trợ chọn hoặc chụp nhiều ảnh cùng lúc. Hệ thống chỉ điền vào ô nhập liệu để bạn kiểm tra lại trước khi Lưu.
              </div>
            </div>

            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={handleOpenCamera}
                disabled={scanning || scanImages.length >= 5}
              >
                <Camera size={14} /> Chụp ảnh trực tiếp
              </button>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => uploadInputRef.current?.click()}
                disabled={scanning || scanImages.length >= 5}
              >
                <Upload size={14} /> Tải ảnh từ máy
              </button>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => setMrzOpen((v) => !v)}
                disabled={scanning}
                title="Giải mã 2 dòng mã MRZ trên hộ chiếu hoàn toàn ngoại tuyến"
              >
                <ScanText size={14} /> {mrzOpen ? 'Ẩn nhập MRZ' : 'Đọc mã MRZ (Offline)'}
              </button>
            </div>
          </div>

          {!isOnline ? (
            <div className="alert-box alert-info" style={{ marginTop: 10, marginBottom: 0 }}>
              Đang ở chế độ ngoại tuyến, vui lòng nhập thông tin thủ công (hoặc dùng tính năng{' '}
              <strong>Đọc mã MRZ (Offline)</strong> ở trên nếu có sẵn 2 dòng mã hộ chiếu).
            </div>
          ) : null}

          {mrzOpen ? (
            <div className="mrz-offline-box">
              <div style={{ fontSize: 12, fontWeight: 600, color: '#1B5E20', marginBottom: 4 }}>
                Nhập hoặc dán 2 dòng mã MRZ ở đáy trang nhân thân hộ chiếu (hoạt động 100% không cần mạng):
              </div>
              <textarea
                className="textarea"
                rows={2}
                value={mrzText}
                onChange={(e) => setMrzText(e.target.value)}
                placeholder={'P<JPNTAKAHASHI<<KENJI<<<<<<<<<<<<<<<<<<<<<<<\nTK88492014JPN8603271M2805152<<<<<<<<<<<<<<04'}
                style={{ fontFamily: 'monospace', fontSize: 12, textTransform: 'uppercase' }}
              />
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 8 }}>
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={() => {
                    setMrzText('');
                    setScanError('');
                  }}
                >
                  Xóa trắng
                </button>
                <button type="button" className="btn btn-primary btn-sm" onClick={handleParseLocalMrz}>
                  <Sparkles size={13} /> Giải mã &amp; Điền vào form
                </button>
              </div>
            </div>
          ) : null}

          <input
            ref={cameraInputRef}
            type="file"
            accept="image/jpeg,image/png,image/webp"
            capture="environment"
            style={{ display: 'none' }}
            onChange={(e) => {
              addSelectedImageFiles(e.target.files);
              e.target.value = '';
            }}
          />
          <input
            ref={uploadInputRef}
            type="file"
            multiple
            accept="image/jpeg,image/png,image/webp"
            style={{ display: 'none' }}
            onChange={(e) => {
              addSelectedImageFiles(e.target.files);
              e.target.value = '';
            }}
          />

          {webcamOpen ? (
            <div
              style={{
                marginTop: 12,
                background: '#0f1c12',
                borderRadius: 10,
                padding: 10,
                color: '#ffffff',
              }}
            >
              {webcamError ? <div className="alert-box alert-error">{webcamError}</div> : null}
              <video
                ref={videoRef}
                autoPlay
                playsInline
                muted
                style={{ width: '100%', maxHeight: 320, borderRadius: 8, background: '#000', objectFit: 'contain' }}
              />
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 8 }}>
                <button type="button" className="btn btn-secondary btn-sm" onClick={stopWebcam}>
                  Đóng camera
                </button>
                <button type="button" className="btn btn-accent btn-sm" onClick={handleCaptureFromWebcam}>
                  <Camera size={14} /> Chụp ảnh này
                </button>
              </div>
            </div>
          ) : null}

          {scanNotice ? (
            <div className="alert-box alert-info" style={{ marginTop: 10, marginBottom: 0 }}>
              {scanNotice}
            </div>
          ) : null}
          {scanError ? (
            <div className="alert-box alert-error" style={{ marginTop: 10, marginBottom: 0 }}>
              {scanError}
            </div>
          ) : null}
          {scanSuccess ? (
            <div className="alert-box alert-warning" style={{ marginTop: 10, marginBottom: 0 }}>
              {scanSuccess}
            </div>
          ) : null}
        </div>
      ) : null}

      <div className={isForeigner && scanImages.length > 0 ? 'ocr-split-layout' : ''}>
        {isForeigner && scanImages.length > 0 ? (
          <div className="ocr-preview-pane">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
              <strong style={{ fontSize: 13, color: '#1B5E20' }}>
                Ảnh đối chiếu ({scanImages.length}/5)
              </strong>
              <button
                type="button"
                className="btn btn-sm btn-secondary"
                onClick={() => {
                  scanImages.forEach((img) => img.previewUrl && URL.revokeObjectURL(img.previewUrl));
                  setScanImages([]);
                  setScanSuccess('');
                  setScanError('');
                }}
              >
                Xóa tất cả
              </button>
            </div>

            <div className="ocr-preview-grid">
              {scanImages.map((img) => (
                <div
                  key={img.id}
                  className="ocr-preview-thumb"
                  onClick={() => setZoomedUrl(img.previewUrl)}
                  title="Bấm để phóng to ảnh đối chiếu"
                >
                  <img src={img.previewUrl} alt={img.name} />
                  <button
                    type="button"
                    className="ocr-preview-remove"
                    onClick={(e) => {
                      e.stopPropagation();
                      removeScanImage(img.id);
                    }}
                    title="Xóa ảnh này"
                  >
                    <X size={13} />
                  </button>
                  <span
                    style={{
                      position: 'absolute',
                      bottom: 4,
                      left: 4,
                      background: 'rgba(0,0,0,0.6)',
                      color: '#fff',
                      borderRadius: 4,
                      padding: '2px 5px',
                      fontSize: 10,
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 3,
                    }}
                  >
                    <ZoomIn size={10} /> Phóng to
                  </span>
                </div>
              ))}
            </div>

            <button
              type="button"
              className="btn btn-accent"
              style={{ width: '100%', marginTop: 12 }}
              onClick={handleScanDocuments}
              disabled={scanning}
            >
              {scanning ? (
                <>
                  <Loader2 size={15} className="spin" /> Đang đọc ảnh giấy tờ...
                </>
              ) : (
                <>
                  <Sparkles size={15} /> Đọc &amp; Điền thông tin tự động
                </>
              )}
            </button>
            <div style={{ fontSize: 11, color: '#647868', marginTop: 6, lineHeight: 1.4 }}>
              Mẹo: Chụp rõ 2 dòng mã MRZ ở đáy Hộ chiếu và mặt Thị thực / Thẻ tạm trú để đạt độ chính xác cao nhất.
            </div>
          </div>
        ) : null}

        <form id="resident-form" onSubmit={handleSubmit} className="form-grid">
        {!isForeigner ? (
          <>
            <div className="form-field">
              <label className="form-label">Họ và tên *</label>
              <input
                className="input"
                required
                value={form.full_name}
                onChange={(e) => setForm({ ...form, full_name: e.target.value })}
                placeholder="Ví dụ: Nguyễn Văn Minh"
              />
            </div>

            <div className="form-field">
              <label className="form-label">Ngày sinh (dd/mm/yyyy) *</label>
              <DateInput
                required
                value={form.dob}
                onChange={(iso) => setForm({ ...form, dob: iso })}
              />
            </div>

            <div className="form-field">
              <label className="form-label">Giới tính</label>
              <select
                className="select"
                value={form.gender}
                onChange={(e) => setForm({ ...form, gender: e.target.value })}
              >
                <option value="Nam">Nam</option>
                <option value="Nữ">Nữ</option>
                <option value="Khác">Khác</option>
              </select>
            </div>

            <div className="form-field">
              <label className="form-label">Số CCCD (12 số) *</label>
              <input
                className="input"
                required
                value={form.id_number}
                onChange={(e) => setForm({ ...form, id_number: e.target.value })}
                placeholder="Nhập 12 chữ số CCCD"
              />
            </div>

            <div className="form-field">
              <label className="form-label">Quê quán</label>
              <input
                className="input"
                value={form.hometown}
                onChange={(e) => setForm({ ...form, hometown: e.target.value })}
                placeholder="Xã/Phường, Huyện/TP, Tỉnh"
              />
            </div>

            <div className="form-field">
              <label className="form-label">Số điện thoại</label>
              <input
                className="input"
                value={form.phone}
                onChange={(e) => setForm({ ...form, phone: e.target.value })}
                placeholder="09xxxxxxxx"
              />
            </div>

            <div className="form-field full">
              <label className="form-label">Nơi đăng ký thường trú gốc</label>
              <input
                className="input"
                value={form.permanent_address}
                onChange={(e) => setForm({ ...form, permanent_address: e.target.value })}
                placeholder="Địa chỉ thường trú ghi trên CCCD / Cơ sở dữ liệu quốc gia"
              />
            </div>

            <div className="form-field">
              <label className="form-label">Nghề nghiệp</label>
              <input
                className="input"
                value={form.occupation}
                onChange={(e) => setForm({ ...form, occupation: e.target.value })}
                placeholder="Công nhân, Sinh viên, Kinh doanh..."
              />
            </div>

            <div className="form-field">
              <label className="form-label">Loại hình cư trú *</label>
              <select
                className="select"
                value={form.residence_type}
                onChange={(e) => setForm({ ...form, residence_type: e.target.value })}
              >
                {RESIDENCE_TYPES.map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </select>
            </div>

            <div className="form-field">
              <label className="form-label">Địa bàn quản lý *</label>
              <select
                className="select"
                required
                value={form.area_id}
                onChange={(e) => setForm({ ...form, area_id: e.target.value })}
              >
                {editableAreas.map((a) => (
                  <option key={a.id} value={String(a.id)}>
                    {a.name}
                  </option>
                ))}
              </select>
            </div>

            <div className="form-field">
              <label className="form-label">Hộ gia đình / Cơ sở lưu trú hiện tại</label>
              <select
                className="select"
                value={form.household_id}
                onChange={(e) => handleHouseholdChange(e.target.value)}
              >
                <option value="">-- Không gắn hộ / Địa chỉ riêng --</option>
                {households.map((h) => (
                  <option key={h.id} value={String(h.id)}>
                    [{h.code}] {h.name} ({h.area})
                  </option>
                ))}
              </select>
            </div>

            <div className="form-field full">
              <label className="form-label">Địa chỉ tạm trú / cư trú hiện tại *</label>
              <input
                className="input"
                required
                value={form.address}
                onChange={(e) => setForm({ ...form, address: e.target.value })}
                placeholder="Số nhà, ngõ, đường, tổ dân phố..."
              />
            </div>

            <div className="form-field">
              <label className="form-label">Số phòng</label>
              <input
                className="input"
                value={form.room_number}
                onChange={(e) => setForm({ ...form, room_number: e.target.value })}
                placeholder="VD: P.204, Phòng 05..."
              />
            </div>

            <div className="form-field">
              <label className="form-label">Cơ sở lưu trú (theo danh sách CSLT)</label>
              <input
                className="input"
                value={form.accommodation_name}
                onChange={(e) => setForm({ ...form, accommodation_name: e.target.value })}
                placeholder="Tên nhà trọ, chung cư, cơ sở lưu trú..."
              />
            </div>

            <div className="form-field">
              <label className="form-label">Phường / Xã</label>
              <input
                className="input"
                value={form.ward}
                onChange={(e) => setForm({ ...form, ward: e.target.value })}
                placeholder="VD: Phường Quyết Thắng"
              />
            </div>

            <div className="form-field">
              <label className="form-label">Tỉnh / Thành phố</label>
              <input
                className="input"
                value={form.province}
                onChange={(e) => setForm({ ...form, province: e.target.value })}
                placeholder="VD: Thái Nguyên"
              />
            </div>

            <div className="form-field">
              <label className="form-label">Thời gian dự kiến tạm trú tại CSLT</label>
              <input
                className="input"
                value={form.expected_stay_duration}
                onChange={(e) => setForm({ ...form, expected_stay_duration: e.target.value })}
                placeholder="VD: 30 ngày, 6 tháng..."
              />
            </div>

            <div className="form-field">
              <label className="form-label">Ngày đi thực tế</label>
              <DateInput
                value={form.actual_departure_date || ''}
                onChange={(iso) => setForm({ ...form, actual_departure_date: iso })}
              />
            </div>

            <div className="form-field">
              <label className="form-label">Người checkout</label>
              <input
                className="input"
                value={form.checkout_by}
                onChange={(e) => setForm({ ...form, checkout_by: e.target.value })}
                placeholder="Tên cán bộ/người xác nhận checkout"
              />
            </div>

            <div className="form-field">
              <label className="form-label">Quan hệ với chủ hộ</label>
              <select
                className="select"
                value={form.relationship}
                onChange={(e) => setForm({ ...form, relationship: e.target.value })}
              >
                {RELATIONSHIPS.map((rel) => (
                  <option key={rel} value={rel}>
                    {rel}
                  </option>
                ))}
              </select>
            </div>

            <div className="form-field">
              <label className="form-label">Trạng thái cư trú</label>
              <select
                className="select"
                value={form.residence_status}
                onChange={(e) => setForm({ ...form, residence_status: e.target.value })}
              >
                {RESIDENCE_STATUSES.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
            </div>

            <div className="form-field full">
              <label className="form-label">Lý do tạm trú / cư trú</label>
              <input
                className="input"
                value={form.stay_reason}
                onChange={(e) => setForm({ ...form, stay_reason: e.target.value })}
                placeholder="Ví dụ: Học tập, Làm việc tại KCN, Ở cùng người thân..."
              />
            </div>

            <div className="form-field">
              <label className="form-label">Ngày đăng ký / bắt đầu *</label>
              <DateInput
                required
                value={form.registration_date}
                onChange={(iso) => setForm({ ...form, registration_date: iso })}
              />
            </div>

            <div className="form-field">
              <label className="form-label">
                Ngày hết hạn {form.residence_type === 'Thường trú' ? '(Để trống nếu không thời hạn)' : ''}
              </label>
              <DateInput
                value={form.expiry_date || ''}
                onChange={(iso) => setForm({ ...form, expiry_date: iso })}
              />
            </div>
          </>
        ) : (
          <>
            <div className="form-field">
              <label className="form-label">
                Họ và tên (theo hộ chiếu) *{renderOcrTag('full_name')}
              </label>
              <input
                className={`input ${getOcrInputClass('full_name')}`.trim()}
                required
                value={form.full_name}
                onChange={(e) => setForm({ ...form, full_name: e.target.value })}
                placeholder="Ví dụ: Kenji Takahashi"
              />
            </div>

            <div className="form-field">
              <label className="form-label">
                Quốc tịch *{renderOcrTag('nationality')}
              </label>
              <input
                className={`input ${getOcrInputClass('nationality')}`.trim()}
                required
                value={form.nationality}
                onChange={(e) => setForm({ ...form, nationality: e.target.value })}
                placeholder="Ví dụ: Nhật Bản, Hàn Quốc, Trung Quốc..."
              />
            </div>

            <div className="form-field">
              <label className="form-label">
                Ngày sinh (dd/mm/yyyy) *{renderOcrTag('dob')}
              </label>
              <DateInput
                required
                className={getOcrInputClass('dob')}
                value={form.dob}
                onChange={(iso) => setForm({ ...form, dob: iso })}
              />
            </div>

            <div className="form-field">
              <label className="form-label">
                Giới tính{renderOcrTag('gender')}
              </label>
              <select
                className={`select ${getOcrInputClass('gender')}`.trim()}
                value={form.gender}
                onChange={(e) => setForm({ ...form, gender: e.target.value })}
              >
                <option value="Nam">Nam</option>
                <option value="Nữ">Nữ</option>
                <option value="Khác">Khác</option>
              </select>
            </div>

            <div className="form-field">
              <label className="form-label">
                Số hộ chiếu (Passport) *{renderOcrTag('id_number')}
              </label>
              <input
                className={`input ${getOcrInputClass('id_number')}`.trim()}
                required
                value={form.id_number}
                onChange={(e) => setForm({ ...form, id_number: e.target.value })}
                placeholder="Số hộ chiếu"
              />
            </div>

            <div className="form-field">
              <label className="form-label">
                Ngày hết hạn hộ chiếu{renderOcrTag('passport_expiry_date')}
              </label>
              <DateInput
                className={getOcrInputClass('passport_expiry_date')}
                value={form.passport_expiry_date || ''}
                onChange={(iso) => setForm({ ...form, passport_expiry_date: iso })}
              />
            </div>

            <div
              className="form-field full"
              style={{
                background: '#f8fbf8',
                border: '1px solid #cfe0cf',
                borderRadius: 10,
                padding: 14,
              }}
            >
              <div style={{ fontWeight: 700, color: '#1B5E20', fontSize: 13.5, marginBottom: 10 }}>
                Giấy tờ nhập cảnh / cư trú (Thẻ tạm trú / Thị thực / Miễn thị thực)
              </div>

              <div className="form-grid">
                <div className="form-field">
                  <label className="form-label">
                    Loại giấy tờ nhập cảnh / cư trú *{renderOcrTag('entry_doc_type')}
                  </label>
                  <select
                    className={`select ${getOcrInputClass('entry_doc_type')}`.trim()}
                    value={form.entry_doc_type}
                    onChange={(e) => {
                      const nextDoc = e.target.value;
                      setForm((prev) => ({
                        ...prev,
                        entry_doc_type: nextDoc,
                        foreigner_category: categoryTouched
                          ? prev.foreigner_category
                          : inferForeignerCategory({
                              entry_doc_type: nextDoc,
                              visa_symbol: prev.visa_symbol,
                              visa_type: prev.visa_type,
                              residence_type: prev.residence_type,
                              sponsor_name: prev.sponsor_name,
                              stay_reason: prev.stay_reason,
                            }),
                      }));
                    }}
                  >
                    {ENTRY_DOC_TYPES.map((dt) => (
                      <option key={dt} value={dt}>
                        {dt}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="form-field">
                  <label className="form-label">
                    Số {form.entry_doc_type || 'Thẻ tạm trú / Thị thực / Miễn thị thực'}
                    {renderOcrTag('visa_number')}
                  </label>
                  <input
                    className={`input ${getOcrInputClass('visa_number')}`.trim()}
                    value={form.visa_number}
                    onChange={(e) => setForm({ ...form, visa_number: e.target.value })}
                    placeholder="Ví dụ: VN-LD2-90112 hoặc TRC-KR-22841"
                  />
                </div>

                <div className="form-field full">
                  <label className="form-label">
                    Ký hiệu thị thực (26 ký hiệu chuẩn){renderOcrTag('visa_symbol')}
                  </label>
                  <VisaSymbolSelect
                    className={getOcrInputClass('visa_symbol')}
                    value={form.visa_symbol}
                    onChange={(sym) =>
                      setForm((prev) => ({
                        ...prev,
                        visa_symbol: sym,
                        foreigner_category: categoryTouched
                          ? prev.foreigner_category
                          : inferForeignerCategory({
                              entry_doc_type: prev.entry_doc_type,
                              visa_symbol: sym,
                              visa_type: prev.visa_type,
                              residence_type: prev.residence_type,
                              sponsor_name: prev.sponsor_name,
                              stay_reason: prev.stay_reason,
                            }),
                      }))
                    }
                  />
                </div>

                <div className="form-field">
                  <label className="form-label">
                    Ngày cấp ({form.entry_doc_type || 'Thẻ TT / Thị thực / Miễn TT'})
                    {renderOcrTag('visa_issue_date')}
                  </label>
                  <DateInput
                    className={getOcrInputClass('visa_issue_date')}
                    value={form.visa_issue_date || ''}
                    onChange={(iso) => setForm({ ...form, visa_issue_date: iso })}
                  />
                </div>

                <div className="form-field">
                  <label className="form-label">
                    Thời hạn / Ngày hết hạn ({form.entry_doc_type || 'Thẻ TT / Thị thực / Miễn TT'})
                    {renderOcrTag('visa_expiry_date')}
                  </label>
                  <DateInput
                    className={getOcrInputClass('visa_expiry_date')}
                    value={form.visa_expiry_date || ''}
                    onChange={(iso) => setForm({ ...form, visa_expiry_date: iso })}
                  />
                </div>
              </div>
            </div>

            <div className="form-field">
              <label className="form-label">
                Ngày nhập cảnh{renderOcrTag('entry_date')}
              </label>
              <DateInput
                className={getOcrInputClass('entry_date')}
                value={form.entry_date || ''}
                onChange={(iso) => setForm({ ...form, entry_date: iso })}
              />
            </div>

            <div className="form-field">
              <label className="form-label">
                Cửa khẩu nhập cảnh{renderOcrTag('entry_port')}
              </label>
              <input
                className={`input ${getOcrInputClass('entry_port')}`.trim()}
                value={form.entry_port}
                onChange={(e) => setForm({ ...form, entry_port: e.target.value })}
                placeholder="Sân bay Nội Bài, Cửa khẩu Hữu Nghị..."
              />
            </div>

            <div className="form-field full">
              <label className="form-label">
                Phân loại theo 04 Diện quản lý (Tầng 4) *{renderOcrTag('foreigner_category')}
              </label>
              <select
                className={`select ${getOcrInputClass('foreigner_category')}`.trim()}
                value={form.foreigner_category}
                onChange={(e) => {
                  setCategoryTouched(true);
                  setForm({ ...form, foreigner_category: e.target.value });
                }}
              >
                {FOREIGNER_CATEGORIES.map((cat) => (
                  <option key={cat.code} value={cat.code}>
                    {cat.code}: {cat.shortTitle}
                  </option>
                ))}
              </select>
              <div style={{ fontSize: 11.5, color: '#546858', marginTop: 4 }}>
                {FOREIGNER_CATEGORIES.find((c) => c.code === form.foreigner_category)?.description}
              </div>
            </div>

            <div className="form-field">
              <label className="form-label">Nghề nghiệp</label>
              <input
                className="input"
                value={form.occupation}
                onChange={(e) => setForm({ ...form, occupation: e.target.value })}
                placeholder="Kỹ sư, Giảng viên, Sinh viên, Lao động..."
              />
            </div>

            <div className="form-field">
              <label className="form-label">Chức vụ</label>
              <input
                className="input"
                value={form.job_position}
                onChange={(e) => setForm({ ...form, job_position: e.target.value })}
                placeholder="Chuyên gia, Quản lý, Nhân viên, Thực tập sinh..."
              />
            </div>

            <div className="form-field">
              <label className="form-label">Nơi làm việc / Học tập</label>
              <input
                className="input"
                value={form.workplace}
                onChange={(e) => setForm({ ...form, workplace: e.target.value })}
                placeholder="Tên công ty, nhà máy, trường học..."
              />
            </div>

            <div className="form-field">
              <label className="form-label">Giấy phép lao động (GPLĐ)</label>
              <select
                className="select"
                value={form.work_permit_status}
                onChange={(e) => setForm({ ...form, work_permit_status: e.target.value })}
              >
                <option value="">-- Chọn tình trạng GPLĐ --</option>
                {WORK_PERMIT_STATUSES.map((w) => (
                  <option key={w} value={w}>
                    {w}
                  </option>
                ))}
              </select>
            </div>

            <div className="form-field full">
              <label className="form-label">Địa chỉ nơi làm việc</label>
              <input
                className="input"
                value={form.workplace_address}
                onChange={(e) => setForm({ ...form, workplace_address: e.target.value })}
                placeholder="Số nhà, đường, KCN, phường/xã nơi làm việc..."
              />
            </div>

            <div className="form-field full">
              <label className="form-label">Mục đích nhập cảnh / lưu trú</label>
              <input
                className="input"
                value={form.stay_reason}
                onChange={(e) => setForm({ ...form, stay_reason: e.target.value })}
                placeholder="Ví dụ: Chuyên gia làm việc, Giảng dạy, Du lịch, Học tập..."
              />
            </div>

            <div className="form-field">
              <label className="form-label">Cơ sở lưu trú (trong hệ thống)</label>
              <select
                className="select"
                value={form.household_id}
                onChange={(e) => handleHouseholdChange(e.target.value)}
              >
                <option value="">-- Chọn cơ sở lưu trú --</option>
                {households.map((h) => (
                  <option key={h.id} value={String(h.id)}>
                    [{h.code}] {h.name} ({h.area})
                  </option>
                ))}
              </select>
            </div>

            <div className="form-field">
              <label className="form-label">Địa bàn quản lý *</label>
              <select
                className="select"
                required
                value={form.area_id}
                onChange={(e) => setForm({ ...form, area_id: e.target.value })}
              >
                {editableAreas.map((a) => (
                  <option key={a.id} value={String(a.id)}>
                    {a.name}
                  </option>
                ))}
              </select>
            </div>

            <div className="form-field">
              <label className="form-label">Cơ sở lưu trú / Người bảo lãnh</label>
              <input
                className="input"
                value={form.sponsor_name}
                onChange={(e) => setForm({ ...form, sponsor_name: e.target.value })}
                placeholder="Tên khách sạn, công ty hoặc người bảo lãnh"
              />
            </div>

            <div className="form-field">
              <label className="form-label">SĐT liên hệ (khách / bảo lãnh)</label>
              <input
                className="input"
                value={form.phone}
                onChange={(e) => setForm({ ...form, phone: e.target.value })}
                placeholder="Số điện thoại liên hệ"
              />
            </div>

            <div className="form-field full">
              <label className="form-label">Địa chỉ lưu trú chi tiết *</label>
              <input
                className="input"
                required
                value={form.address}
                onChange={(e) => setForm({ ...form, address: e.target.value })}
                placeholder="Số phòng, số nhà, tên cơ sở, tổ dân phố..."
              />
            </div>

            <div className="form-field">
              <label className="form-label">Số phòng</label>
              <input
                className="input"
                value={form.room_number}
                onChange={(e) => setForm({ ...form, room_number: e.target.value })}
                placeholder="VD: P.402, Căn 1206..."
              />
            </div>

            <div className="form-field">
              <label className="form-label">Cơ sở lưu trú (tên trên phiếu/Excel)</label>
              <input
                className="input"
                value={form.accommodation_name}
                onChange={(e) => setForm({ ...form, accommodation_name: e.target.value })}
                placeholder="Tên khách sạn, căn hộ, ký túc xá..."
              />
            </div>

            <div className="form-field">
              <label className="form-label">Phường / Xã</label>
              <input
                className="input"
                value={form.ward}
                onChange={(e) => setForm({ ...form, ward: e.target.value })}
                placeholder="VD: Phường Quyết Thắng"
              />
            </div>

            <div className="form-field">
              <label className="form-label">Tỉnh / Thành phố</label>
              <input
                className="input"
                value={form.province}
                onChange={(e) => setForm({ ...form, province: e.target.value })}
                placeholder="VD: Thái Nguyên"
              />
            </div>

            <div className="form-field">
              <label className="form-label">Thời gian dự kiến tạm trú tại CSLT</label>
              <input
                className="input"
                value={form.expected_stay_duration}
                onChange={(e) => setForm({ ...form, expected_stay_duration: e.target.value })}
                placeholder="VD: 15 ngày, 01/12/2026 - 15/12/2026..."
              />
            </div>

            <div className="form-field">
              <label className="form-label">Mục đích nhập cảnh (theo biểu Excel)</label>
              <input
                className="input"
                value={form.entry_purpose}
                onChange={(e) => setForm({ ...form, entry_purpose: e.target.value })}
                placeholder="VD: Du lịch, Làm việc, Học tập..."
              />
            </div>

            <div className="form-field">
              <label className="form-label">Ngày đi thực tế</label>
              <DateInput
                value={form.actual_departure_date || ''}
                onChange={(iso) => setForm({ ...form, actual_departure_date: iso })}
              />
            </div>

            <div className="form-field">
              <label className="form-label">Người checkout</label>
              <input
                className="input"
                value={form.checkout_by}
                onChange={(e) => setForm({ ...form, checkout_by: e.target.value })}
                placeholder="Tên người thực hiện checkout"
              />
            </div>

            <div className="form-field">
              <label className="form-label">Loại hình cư trú *</label>
              <select
                className="select"
                value={form.residence_type}
                onChange={(e) => setForm({ ...form, residence_type: e.target.value })}
              >
                {FOREIGNER_RESIDENCE_TYPES.map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </select>
            </div>

            <div className="form-field">
              <label className="form-label">Trạng thái khai báo</label>
              <select
                className="select"
                value={form.declaration_status}
                onChange={(e) => setForm({ ...form, declaration_status: e.target.value })}
              >
                {DECLARATION_STATUSES.map((st) => (
                  <option key={st} value={st}>
                    {st}
                  </option>
                ))}
              </select>
            </div>

            <div className="form-field">
              <label className="form-label">Ngày nhập máy *</label>
              <DateInput
                required
                value={form.system_entry_date || getTodayIso()}
                onChange={(iso) => setForm({ ...form, system_entry_date: iso })}
              />
            </div>

            <div className="form-field">
              <label className="form-label">Ngày đến *</label>
              <DateInput
                required
                value={form.registration_date}
                onChange={(iso) => setForm({ ...form, registration_date: iso })}
              />
            </div>

            <div className="form-field">
              <label className="form-label">Ngày hết hạn khai báo tạm trú tại địa bàn *</label>
              <DateInput
                required
                value={form.expiry_date || ''}
                onChange={(iso) => setForm({ ...form, expiry_date: iso })}
              />
            </div>

            <div className="form-field">
              <label className="form-label">Trạng thái cư trú</label>
              <select
                className="select"
                value={form.residence_status}
                onChange={(e) => setForm({ ...form, residence_status: e.target.value })}
              >
                {RESIDENCE_STATUSES.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
            </div>

            <div
              className="form-field full"
              style={{
                background: '#fffdf5',
                border: '1px solid #f7d97e',
                borderRadius: 10,
                padding: '10px 14px',
              }}
            >
              <div style={{ fontSize: 12, fontWeight: 700, color: '#9a5b00', marginBottom: 4 }}>
                Tự động tính số ngày cư trú (từ Ngày nhập máy)
              </div>
              {stayDuration ? (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 6, fontSize: 13 }}>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, alignItems: 'center' }}>
                    <span>
                      Số ngày cư trú:{' '}
                      <strong style={{ color: '#1B5E20', fontSize: 15 }}>{stayDuration.days} ngày</strong>
                    </span>
                    {stayDuration.days >= 60 ? (
                      <span className="badge badge-danger" style={{ fontWeight: 700 }}>
                        ≥ 60 ngày
                      </span>
                    ) : null}
                    <span>•</span>
                    <span>
                      Quy đổi: <strong>{stayDuration.ymd.fullLabel}</strong>
                    </span>
                    <span>•</span>
                    <span className="badge badge-warning">{stayDuration.group?.label}</span>
                  </div>
                  <div style={{ fontSize: 12, color: '#334e3a' }}>
                    Tính từ Ngày nhập máy <strong>{formatDate(stayDuration.startIso)}</strong> →{' '}
                    <strong>{formatDate(stayDuration.endIso)}</strong>
                    {stayDuration.endKind === 'actual_departure'
                      ? ' (Ngày đi thực tế)'
                      : stayDuration.endKind === 'expected_stay'
                      ? ' (Thời gian dự kiến tại CSLT)'
                      : stayDuration.usedToday
                      ? ' (tính đến ngày hiện tại)'
                      : ' (Hạn tạm trú)'}
                    {stayDuration.elapsedDays !== null && stayDuration.elapsedDays !== undefined ? (
                      <>
                        {' '}
                        • Số ngày đã ở thực tế (đến hôm nay):{' '}
                        <strong>{stayDuration.elapsedDays} ngày</strong>
                      </>
                    ) : null}
                  </div>
                </div>
              ) : (
                <div style={{ fontSize: 12.5, color: '#647868' }}>
                  Nhập Ngày nhập máy và Hạn tạm trú / Ngày đi dự kiến để tự động tính số ngày cư trú.
                </div>
              )}
            </div>
          </>
        )}

        <div
          className="form-field full"
          style={{
            background: '#f8fbf8',
            border: '1px solid #cfe0cf',
            borderRadius: 10,
            padding: 14,
          }}
        >
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 10,
              flexWrap: 'wrap',
            }}
          >
            <label className="form-label" style={{ margin: 0, fontSize: 13.5, color: '#1B5E20' }}>
              Trẻ em ở cùng (kèm Quốc tịch)
            </label>
            <div className="tab-pills">
              <button
                type="button"
                className={`tab-pill ${!form.has_children ? 'active' : ''}`}
                onClick={() => handleToggleChildren(false)}
              >
                Không có trẻ em ở cùng
              </button>
              <button
                type="button"
                className={`tab-pill ${form.has_children ? 'active' : ''}`}
                onClick={() => handleToggleChildren(true)}
              >
                Có trẻ em ở cùng
              </button>
            </div>
          </div>

          {form.has_children ? (
            <div style={{ marginTop: 12 }}>
              <div style={{ display: 'flex', alignItems: 'flex-end', gap: 12, flexWrap: 'wrap', marginBottom: 10 }}>
                <div style={{ width: 170 }}>
                  <label className="form-label">Số lượng trẻ em</label>
                  <input
                    type="number"
                    min={1}
                    max={30}
                    className="input"
                    value={form.children_count}
                    onChange={(e) => handleChildrenCountChange(e.target.value)}
                  />
                </div>
                <button type="button" className="btn btn-secondary btn-sm" onClick={addChildRow}>
                  <Plus size={14} /> Thêm trẻ em
                </button>
              </div>

              <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                {form.children.map((child, idx) => (
                  <div
                    key={idx}
                    style={{
                      background: '#ffffff',
                      border: '1px solid #d9e4d9',
                      borderRadius: 8,
                      padding: 10,
                      display: 'grid',
                      gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))',
                      gap: 8,
                      alignItems: 'end',
                    }}
                  >
                    <div>
                      <label className="form-label" style={{ fontSize: 11.5 }}>
                        Họ tên trẻ em #{idx + 1} *
                      </label>
                      <input
                        className="input"
                        value={child.full_name}
                        onChange={(e) => updateChildRow(idx, { full_name: e.target.value })}
                        placeholder="Họ và tên trẻ em..."
                      />
                    </div>
                    <div>
                      <label className="form-label" style={{ fontSize: 11.5 }}>
                        Ngày sinh (dd/mm/yyyy)
                      </label>
                      <DateInput
                        value={child.dob}
                        onChange={(iso) =>
                          updateChildRow(idx, {
                            dob: iso,
                            age: iso ? calcAgeFromIso(iso) : child.age,
                          })
                        }
                      />
                    </div>
                    <div style={{ maxWidth: 95 }}>
                      <label className="form-label" style={{ fontSize: 11.5 }}>
                        Tuổi
                      </label>
                      <input
                        className="input"
                        value={child.age}
                        onChange={(e) => updateChildRow(idx, { age: e.target.value })}
                        placeholder="VD: 6"
                      />
                    </div>
                    <div>
                      <label className="form-label" style={{ fontSize: 11.5 }}>
                        Giới tính
                      </label>
                      <select
                        className="select"
                        value={child.gender}
                        onChange={(e) => updateChildRow(idx, { gender: e.target.value })}
                      >
                        <option value="Nam">Nam</option>
                        <option value="Nữ">Nữ</option>
                        <option value="Khác">Khác</option>
                      </select>
                    </div>
                    <div>
                      <label className="form-label" style={{ fontSize: 11.5 }}>
                        Quốc tịch trẻ em *
                      </label>
                      <input
                        className="input"
                        value={child.nationality}
                        onChange={(e) => updateChildRow(idx, { nationality: e.target.value })}
                        placeholder="VD: Việt Nam, Hàn Quốc..."
                      />
                    </div>
                    <div>
                      <label className="form-label" style={{ fontSize: 11.5 }}>
                        Quan hệ / Ghi chú
                      </label>
                      <input
                        className="input"
                        value={child.relationship_note}
                        onChange={(e) => updateChildRow(idx, { relationship_note: e.target.value })}
                        placeholder="Con ruột, cháu..."
                      />
                    </div>
                    <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
                      <button
                        type="button"
                        className="btn btn-danger btn-icon"
                        onClick={() => removeChildRow(idx)}
                        title="Xóa trẻ em này"
                      >
                        <Trash2 size={14} />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          ) : null}
        </div>

        <div className="form-field full">
          <label className="form-label">Ghi chú hành chính</label>
          <textarea
            className="textarea"
            rows={2}
            value={form.notes}
            onChange={(e) => setForm({ ...form, notes: e.target.value })}
            placeholder="Thông tin bổ sung (số phòng, giấy tờ kèm theo...)"
          />
        </div>
      </form>
      </div>

      {zoomedUrl ? (
        <div
          onMouseDown={(e) => e.stopPropagation()}
          onClick={(e) => {
            e.stopPropagation();
            if (e.target === e.currentTarget) setZoomedUrl('');
          }}
          style={{
            position: 'fixed',
            inset: 0,
            background: 'rgba(0,0,0,0.82)',
            zIndex: 120,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: 20,
          }}
        >
          <button
            type="button"
            className="close-white-btn"
            onClick={() => setZoomedUrl('')}
            style={{ position: 'absolute', top: 16, right: 16 }}
            aria-label="Đóng xem ảnh lớn"
          >
            <X size={20} />
          </button>
          <img
            src={zoomedUrl}
            alt="Ảnh giấy tờ phóng to"
            style={{ maxWidth: '94vw', maxHeight: '88vh', borderRadius: 8, boxShadow: '0 8px 32px rgba(0,0,0,0.45)' }}
          />
        </div>
      ) : null}
    </Modal>
  );
}
